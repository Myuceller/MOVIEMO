import { getServerI18n } from "@/lib/i18n-server";
import { ArrowUp } from "lucide-react";
import { PublicLayout } from "@/components/public/public-layout";
import { PolicyLinks, type PolicyName } from "./policy-links";
import { PolicyMain } from "./policy-main";
import styles from "./policy-document.module.css";

interface PolicySection {
  id: string;
  title: string;
  paragraphs: readonly string[];
  links?: readonly { label: string; href: string }[];
}

interface PolicyDocumentProps {
  currentPolicy?: PolicyName;
  title: string;
  summary: string;
  documentDate: string;
  sections: readonly PolicySection[];
}

function sectionNumber(index: number) {
  return String(index + 1).padStart(2, "0");
}

async function PolicyContents({ sections }: { sections: readonly PolicySection[] }) {
  const { t } = await getServerI18n();
  const links = (
    <ol className={styles.entries}>
      {sections.map((section, index) => (
        <li key={section.id}>
          <a href={`#${section.id}`}>
            <span aria-hidden="true">{sectionNumber(index)}</span>
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <nav className={styles.contents} aria-label={t("문서 목차")}>
      <div className={styles.sidebar}>
        <h2>{t("목차")}</h2>
        {links}
      </div>
      <details className={styles.mobileContents}>
        <summary>{t("목차")}</summary>
        {links}
      </details>
    </nav>
  );
}

export async function PolicyDocument({
  title,
  summary,
  documentDate,
  currentPolicy,
  sections,
}: PolicyDocumentProps) {
  const { t } = await getServerI18n();
  return (
    <PublicLayout>
      <PolicyMain className={styles.document}>
        <header className={styles.heading}>
          <div className={styles.toolbar}>
            <PolicyLinks currentPolicy={currentPolicy} />
            <span className={styles.documentDate}>
              {t("문서 기준일")}{" "}<time dateTime={documentDate}>{documentDate}</time>
            </span>
          </div>
          <h1>{title}</h1>
          <p>{summary}</p>
        </header>
        <div className={styles.body}>
          <PolicyContents sections={sections} />
          <article aria-label={title}>
            {sections.map((section, index) => (
              <section key={section.id} className={styles.section}>
                <h2 id={section.id} tabIndex={-1}>
                  <span aria-hidden="true">{sectionNumber(index)}</span>
                  {section.title}
                </h2>
                {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                {section.links && (
                  <ul className={styles.references}>
                    {section.links.map(link => (
                      <li key={link.href}>
                        <a href={link.href} rel="noreferrer">{link.label}</a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
            <a className={styles.backToTop} href="#main">
              {t("맨 위로")}{" "}<ArrowUp size={16} aria-hidden="true" />
            </a>
          </article>
        </div>
      </PolicyMain>
    </PublicLayout>
  );
}
