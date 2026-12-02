import { KingStarLogoMark } from '@/features/layout/KingStarLogoMark'

export function AgentEmptyState() {
  return (
    <section aria-label="开始研究对话" className="ks-agent-welcome ks-agent-start">
      <div className="ks-agent-start-logo"><KingStarLogoMark size={50} /></div>
      <h2>今天想<span>研究</span>什么？</h2>
    </section>
  )
}
