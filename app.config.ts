/**
 * Branding, read from environment variables at build time (see .env.example).
 * Shared by the Vite build (page title, web manifest) and the app itself.
 */
export type AppConfig = {
  /** Shown in the top bar, the browser tab and under the app icon on a phone. */
  name: string
  /** One line on the sign-in screen. */
  tagline: string
  /** Small label above the progress number on the dashboard. */
  headline: string
  /** Lucide icon key for the logo, one of the group icon keys (package, laptop, tv, ...). */
  icon: string
  /** Accent colour used for the installed app's status bar. */
  themeColor: string
}

export function readAppConfig(env: Record<string, string | undefined>): AppConfig {
  return {
    name: env.VITE_APP_NAME || 'Liste',
    tagline: env.VITE_APP_TAGLINE || 'Alınacakları birlikte seçtiğimiz yer.',
    headline: env.VITE_APP_HEADLINE || 'İlerleme',
    icon: env.VITE_APP_ICON || 'package',
    themeColor: env.VITE_APP_THEME_COLOR || '#2f5d4e',
  }
}
