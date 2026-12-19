import { Instagram, Music2 } from "lucide-react";
import { INSTAGRAM_URL, TIKTOK_URL } from "../lib/social";

const LINK =
  "inline-flex items-center justify-center gap-2 rounded-pill border border-forest px-5 py-2.5 text-body font-medium text-forest hover:bg-forest hover:text-white";

/** Invites the customer to leave a review on our Instagram or TikTok. */
export function ReviewLinks({ className = "" }: { className?: string }) {
  return (
    <section className={`rounded-card bg-sage/60 p-5 text-center ${className}`}>
      <h2 className="text-body-lg font-semibold text-ink">Déjanos tu reseña</h2>
      <p className="mt-1 text-body text-muted">Cuéntanos cómo te fue en un comentario de nuestras redes.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
          <Instagram size={18} strokeWidth={1.75} /> Instagram
        </a>
        <a href={TIKTOK_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
          <Music2 size={18} strokeWidth={1.75} /> TikTok
        </a>
      </div>
    </section>
  );
}
