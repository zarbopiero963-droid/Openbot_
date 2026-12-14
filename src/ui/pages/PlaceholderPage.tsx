import './PlaceholderPage.css'

interface PlaceholderPageProps {
  title: string
  description: string
  etapa: string
}

export function PlaceholderPage({ title, description, etapa }: PlaceholderPageProps) {
  return (
    <div className="bolt-placeholder-page">
      <h3>{title}</h3>
      <p>{description}</p>
      <span className="bolt-placeholder-page__etapa">Implementação: {etapa}</span>
    </div>
  )
}
