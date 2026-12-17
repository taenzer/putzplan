import type { Metadata } from "next";
import { getImageProps } from "next/image";
import { PageIntro } from "@/components/ui";
import { de } from "@/i18n/de";
import shots from "./shots.json";

export const metadata: Metadata = { title: de.help.title };

type ShotName = keyof typeof shots;

/**
 * The help page (SPEC §15): every feature explained in plain words, with
 * screenshots of a demo household in light and dark. The screenshots are made
 * by scripts/help-screenshots; their sizes come from `shots.json`.
 */
export default function HelpPage() {
  return (
    <>
      <PageIntro title={de.help.title}>{de.help.intro}</PageIntro>

      <nav aria-label={de.help.contents} className="rounded-2xl bg-surface-muted px-4 py-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{de.help.contents}</h2>
        <ol className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {de.help.sections.map((s, i) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="flex gap-2 py-0.5 font-medium text-accent-strong hover:underline">
                <span className="tabular w-5 shrink-0 text-right text-muted">{i + 1}.</span>
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {de.help.sections.map((s, i) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-20 border-b border-border py-7 last:border-b-0">
          <h2 id={`${s.id}-title`} className="flex items-baseline gap-2 text-xl font-bold tracking-tight">
            <span className="tabular text-base text-accent">{i + 1}.</span>
            {s.title}
          </h2>
          <div className="mt-2 space-y-2 text-[15px] leading-relaxed">
            {s.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          {s.shots.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-4">
              {s.shots.map((shot) => (
                <Shot key={shot.name} name={shot.name as ShotName} alt={shot.alt} />
              ))}
            </div>
          )}
          {s.tips.length > 0 && (
            <ul className="mt-4 space-y-1.5 rounded-xl bg-accent-faint px-4 py-3 text-sm leading-relaxed">
              {s.tips.map((tip) => (
                <li key={tip} className="flex gap-2">
                  <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}

/**
 * One screenshot, light or dark like the device. Whole phone screens are shown
 * small in a phone-like frame; cut-outs of the screen at their natural size.
 */
function Shot({ name, alt }: { name: ShotName; alt: string }) {
  const { width, height } = shots[name];
  const screen = height > 700;
  const common = { alt, width, height, sizes: screen ? "260px" : "(max-width: 400px) 100vw, 358px" };
  const { props: light } = getImageProps({ ...common, src: `/help/${name}-light.png` });
  const {
    props: { srcSet: dark },
  } = getImageProps({ ...common, src: `/help/${name}-dark.png` });
  return (
    <picture
      className={
        screen
          ? "block w-[260px] overflow-hidden rounded-[28px] border-[6px] border-text/85 shadow-lg"
          : "block w-full max-w-[358px] overflow-hidden rounded-[18px]"
      }
    >
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes with the props */}
      <img {...light} loading="lazy" className="block h-auto w-full" />
    </picture>
  );
}
