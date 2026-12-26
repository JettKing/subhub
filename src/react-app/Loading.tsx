import { LoaderCircle } from "lucide-react";

export default function Loading({ message }: { message: string }) {
  return <main className="login-page loading-page">
    <div className="orb orb-a"/><div className="orb orb-b"/>
    <section className="loading-card" role="status" aria-live="polite">
      <strong className="loading-brand-name">SUBHUB</strong>
      <LoaderCircle className="loading-spinner" size={24}/>
      <span className="loading-message">{message}</span>
    </section>
  </main>;
}
