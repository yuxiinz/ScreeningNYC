function stripTrailingSlash(input: string) {
  return input.replace(/\/+$/, '')
}

export const authEnv = {
  secret: process.env.AUTH_SECRET,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  resendApiKey: process.env.RESEND_API_KEY,
  emailFrom: process.env.EMAIL_FROM,
}

export function isGoogleAuthConfigured() {
  return Boolean(authEnv.googleClientId && authEnv.googleClientSecret)
}

export function isMagicLinkConfigured() {
  return Boolean(authEnv.resendApiKey && authEnv.emailFrom)
}

// Public origin of the site, used in every absolute link we send out
// (verification emails, reminders, marketplace notifications).
export function getAppBaseUrl() {
  const baseUrl = process.env.APP_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('APP_BASE_URL is not set')
  }

  return stripTrailingSlash(baseUrl)
}

export function getAuthFeatureFlags() {
  return {
    google: isGoogleAuthConfigured(),
    magicLink: isMagicLinkConfigured(),
  }
}
