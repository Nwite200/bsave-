import bcrypt from 'bcryptjs'
import type { Env } from '../http'

const encoder = new TextEncoder()
const PBKDF2_ITERATIONS = 100_000

function base64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function equal(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return difference === 0
}

export function usesPbkdf2(env: Env): boolean {
  return String(env.AUTH_HASH_ALGO ?? 'bcrypt').toLowerCase() === 'pbkdf2'
}

export function needsRehash(env: Env, stored: string): boolean {
  return usesPbkdf2(env) && !String(stored).startsWith('pbkdf2$')
}

export async function hashPassword(env: Env, password: string): Promise<string> {
  if (!usesPbkdf2(env)) return bcrypt.hash(password, 10)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' }, key, 256)
  return `pbkdf2$${PBKDF2_ITERATIONS}$${base64(salt)}$${base64(new Uint8Array(bits))}`
}

export async function verifyPassword(env: Env, password: string, stored: string): Promise<boolean> {
  const value = String(stored ?? '')
  if (value.startsWith('pbkdf2$')) {
    const [, iterationsRaw, saltRaw, hashRaw] = value.split('$')
    const iterations = Number(iterationsRaw)
    if (!Number.isInteger(iterations) || iterations < 10_000 || !saltRaw || !hashRaw) return false
    const salt = fromBase64(saltRaw)
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256)
    return equal(base64(new Uint8Array(bits)), hashRaw)
  }
  try {
    return await bcrypt.compare(password, value)
  } catch {
    return false
  }
}
