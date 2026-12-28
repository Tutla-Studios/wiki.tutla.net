const LINKS = [
  { label: "Privacy", href: "https://tutla.net/legal/privacy" },
  { label: "Cookies", href: "https://tutla.net/legal/cookies" },
]

export default function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-4 ${className}`}>
      {LINKS.map((l) => (
        <a key={l.href} href={l.href} className="text-muted no-underline transition-colors hover:text-fg">
          {l.label}
        </a>
      ))}
    </span>
  )
}
