import { vercelAdapter } from '@flags-sdk/vercel'
import { flag } from 'flags/next'

export const aiAssistantFlag = flag<boolean>({
  key: 'ai-assistant',
  description: 'Enable or disable the Asistente IA chat feature in FeedReader',
  defaultValue: false,
  options: [
    { label: 'Off', value: false },
    { label: 'On', value: true },
  ],
  adapter: vercelAdapter,
})
