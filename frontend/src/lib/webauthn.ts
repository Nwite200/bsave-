import { api, ensureCsrf } from './api'

export interface WebAuthnCredentialInfo {
  id: number
  name: string
  created_at: string
  last_used_at?: string | null
}

function decodeBase64Url(value: string): Uint8Array {
  const normalised = value.replaceAll('-', '+').replaceAll('_', '/')
  const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function encodeBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function encodeBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

export async function biometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) return false
  if (!window.isSecureContext) return false
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

function messageFor(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return 'The biometric prompt was cancelled or timed out.'
  if (name === 'InvalidStateError') return 'This device is already registered. Remove the old credential first.'
  if (name === 'SecurityError') return 'Biometric sign-in requires a secure (HTTPS or localhost) connection.'
  if (name === 'NotSupportedError') return 'This browser or device does not support biometric sign-in.'
  return error instanceof Error ? error.message : 'The biometric operation could not be completed.'
}

export async function enrollBiometric(name = 'This device'): Promise<WebAuthnCredentialInfo> {
  await ensureCsrf()
  const optionsResponse = await api.post('/auth/webauthn/register/options')
  const source = optionsResponse.data.publicKey
  const publicKey: PublicKeyCredentialCreationOptions = {
    ...source,
    challenge: decodeBase64Url(source.challenge),
    user: { ...source.user, id: decodeBase64Url(source.user.id) },
    excludeCredentials: (source.excludeCredentials ?? []).map((credential: { id: string; type: PublicKeyCredentialType; transports?: AuthenticatorTransport[] }) => ({
      ...credential,
      id: decodeBase64Url(credential.id),
    })),
    authenticatorSelection: {
      ...source.authenticatorSelection,
      authenticatorAttachment: 'platform',
      userVerification: 'required',
      residentKey: 'preferred',
    },
  }

  let credential: Credential | null
  try {
    credential = await navigator.credentials.create({ publicKey })
  } catch (error) {
    throw new Error(messageFor(error))
  }
  if (!credential || credential.type !== 'public-key') throw new Error('No biometric credential was created.')

  const response = (credential as PublicKeyCredential).response as AuthenticatorAttestationResponse
  const result = await api.post('/auth/webauthn/register', {
    name,
    rawId: encodeBase64Url((credential as PublicKeyCredential).rawId),
    clientDataJSON: encodeBase64(response.clientDataJSON),
    attestationObject: encodeBase64(response.attestationObject),
    transports: response.getTransports?.() ?? [],
    ceremony_token: optionsResponse.data.ceremony_token,
  })

  return result.data.data as WebAuthnCredentialInfo
}

export async function biometricLogin(email: string, portal: 'customer' | 'staff') {
  await ensureCsrf()
  const optionsResponse = await api.post('/auth/webauthn/login/options', { email, portal })
  const source = optionsResponse.data.publicKey
  const publicKey: PublicKeyCredentialRequestOptions = {
    ...source,
    challenge: decodeBase64Url(source.challenge),
    allowCredentials: (source.allowCredentials ?? []).map((credential: { id: string; type: PublicKeyCredentialType; transports?: AuthenticatorTransport[] }) => ({
      ...credential,
      id: decodeBase64Url(credential.id),
    })),
    userVerification: 'required',
  }

  let credential: Credential | null
  try {
    credential = await navigator.credentials.get({ publicKey })
  } catch (error) {
    throw new Error(messageFor(error))
  }
  if (!credential || credential.type !== 'public-key') throw new Error('Biometric sign-in was not completed.')

  const response = (credential as PublicKeyCredential).response as AuthenticatorAssertionResponse
  const result = await api.post('/auth/webauthn/login', {
    credential_id: encodeBase64Url((credential as PublicKeyCredential).rawId),
    clientDataJSON: encodeBase64(response.clientDataJSON),
    authenticatorData: encodeBase64(response.authenticatorData),
    signature: encodeBase64(response.signature),
    ceremony_token: optionsResponse.data.ceremony_token,
  })

  return result.data.user
}
