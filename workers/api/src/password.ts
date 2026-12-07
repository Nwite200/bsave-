const encoder = new TextEncoder()

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index]
  return difference === 0
}

const PBKDF2_ITERATIONS = 100_000
const PBKDF2_PREFIX = 'pbkdf2$sha256'

/**
 * Workers-native password hash. WebCrypto keeps the derivation off the
 * JavaScript CPU budget, unlike synchronous bcrypt.
 */
export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const bits = await derive(password, salt, iterations)
  return `${PBKDF2_PREFIX}$${iterations}$${toBase64Url(salt)}$${toBase64Url(bits)}`
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256,
  )
  return new Uint8Array(bits)
}

/**
 * Verifies either the Workers PBKDF2 format or a Laravel bcrypt hash.
 * bcrypt is supported for parity with existing Laravel users; it is
 * CPU-expensive and should be reviewed before production traffic.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (stored.startsWith(`${PBKDF2_PREFIX}$`)) {
    const [, , iterationsRaw, saltRaw, hashRaw] = stored.split('$')
    const iterations = Number(iterationsRaw)
    if (!Number.isSafeInteger(iterations) || iterations < 10_000 || iterations > 1_000_000) return false
    const expected = fromBase64Url(hashRaw)
    const actual = await derive(password, fromBase64Url(saltRaw), iterations)
    return constantTimeEqual(actual, expected)
  }

  if (stored.startsWith('$2')) {
    const { default: bcrypt } = await import('bcryptjs')
    try {
      return await bcrypt.compare(password, stored)
    } catch {
      return false
    }
  }

  return false
}
