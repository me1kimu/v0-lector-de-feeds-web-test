import { encryptFlagValues } from 'flags'
import { FlagValues } from 'flags/react'
import { FeedApp } from '@/components/feed/feed-app'
import { aiAssistantFlag } from '@/flags'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const aiAssistantEnabled = await aiAssistantFlag()
  const encryptedFlagValues = process.env.FLAGS_SECRET
    ? await encryptFlagValues({ [aiAssistantFlag.key]: aiAssistantEnabled })
    : null

  return (
    <>
      <FeedApp aiAssistantEnabled={aiAssistantEnabled} />
      {encryptedFlagValues ? <FlagValues values={encryptedFlagValues} /> : null}
    </>
  )
}
