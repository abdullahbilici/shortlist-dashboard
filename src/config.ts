import { readAppConfig } from '../app.config'

export const app = readAppConfig(import.meta.env as Record<string, string | undefined>)
