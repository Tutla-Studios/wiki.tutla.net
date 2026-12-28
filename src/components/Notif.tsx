import { AlertTriangle, Info, OctagonAlert } from "lucide-react"

// Callout box for the !((title)[text]) syntax. A title starting with
// "warning" or "important" picks the colour; anything else is a note.
export default function Notif({ title, children }: { title: string; children: React.ReactNode }) {
  const kind = title.split(" ")[0]
  const tone = kind.includes("warning") ? "warn" : kind.includes("important") ? "danger" : "accent"
  const label = title.replace("warning", "").replace("important", "").trim()
  const Icon = tone === "warn" ? AlertTriangle : tone === "danger" ? OctagonAlert : Info
  const styles = {
    warn: "border-warn/50 bg-warn/10 [&_.notif-icon]:text-warn",
    danger: "border-danger/50 bg-danger/10 [&_.notif-icon]:text-danger",
    accent: "border-accent/40 bg-accent/[0.07] [&_.notif-icon]:text-accent",
  }[tone]

  return (
    <div className={`not-prose my-5 flex gap-3 rounded-lg border px-4 py-3 text-[0.95em] leading-relaxed text-fg ${styles}`}>
      <Icon size={18} className="notif-icon mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {label && <p className="mb-1 font-semibold text-fg-strong">{label}</p>}
        <div className="[&_p]:m-0">{children}</div>
      </div>
    </div>
  )
}
