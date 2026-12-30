import { SNS_LINK_SERVICES, validSnsUrl, type SnsLinks } from '@/lib/snsLinks';
import { isProcomSampleUrl } from '@/lib/sampleLinks';
import { normalizeXUsername } from '@/lib/xUsername';
import styles from './SnsLinksBlock.module.css';

const logos: Record<keyof SnsLinks, string> = {
  x: 'x-black.png',
  threads: 'threads-logo-black.svg',
  instagram: 'Instagram_Glyph_Gradient.png',
  youtube: 'youtube-small-red.svg',
  line: 'LINE_Brand_icon.png',
  note: 'note-square.svg',
  facebook: 'Facebook_Logo_Primary.png',
};

// ロゴの表示対象だけを絞り、保存可能なURLとリンク先は変えない。
function showLogo(id: keyof SnsLinks, href: string) {
  if (id === 'x') {
    return !!normalizeXUsername(href) && /^\/[^/]+\/?$/.test(new URL(href).pathname);
  }
  if (id === 'youtube') {
    const { hostname, pathname, searchParams } = new URL(href);
    if (hostname.replace(/^www\./, '') === 'youtu.be') return /^\/[\w-]+\/?$/.test(pathname);
    if (pathname === '/watch') return !!searchParams.get('v');
    if (pathname === '/playlist') return !!searchParams.get('list');
    return pathname === '/' || /^\/(?:@[^/]+|(?:channel|c|user|shorts|live|embed)\/[^/]+)(?:\/|$)/.test(pathname);
  }
  return true;
}

function ServiceIcon({ id, sample = false }: { id: keyof SnsLinks; sample?: boolean }) {
  if (sample) return <span className={styles.sample} aria-hidden="true">サンプル</span>;
  return (
    <span className={styles.icon} data-service={id} aria-hidden="true"
      style={{ backgroundImage: `url(/sns-links/${logos[id]})` }} />
  );
}

function IconRow({ value, preview, allowSamples }: { value: SnsLinks; preview?: 'inline' | 'page'; allowSamples: boolean }) {
  const links = SNS_LINK_SERVICES.map(service => {
    const href = value[service.id];
    if (!validSnsUrl(service, href, allowSamples)) return null;
    const sample = isProcomSampleUrl(href);
    if (!sample && !showLogo(service.id, href)) return null;
    const label = sample ? `${service.name}のサンプル（Procom）` : service.name;
    const content = <ServiceIcon id={service.id} sample={sample} />;
    // YouTubeのロゴはプレビューでもコンテンツへのリンクにする。
    if (preview && (sample || service.id !== 'youtube')) {
      return (
        <span key={service.id} className={styles.item} role="img"
          title={label} aria-label={label}>
          {content}
        </span>
      );
    }
    return (
      <a className={styles.item} key={service.id} href={href} title={label} target="_blank" rel="noopener noreferrer"
        aria-label={`${label}（新しいタブで開く）`}>
        {content}
      </a>
    );
  });
  if (preview === 'inline') {
    return (
      <div className={styles.links} role="group" aria-label="SNSプレビュー" aria-live="polite">
        {links.some(Boolean) ? links : <span className={styles.hint}>URLを入力するとアイコンが表示されます</span>}
      </div>
    );
  }
  return links.some(Boolean) ? <nav className={styles.links} aria-label="SNS">{links}</nav> : null;
}

export default function SnsLinksBlock({ value = {}, editable, preview = false, allowSamples, onChange }: {
  allowSamples: boolean;
  value?: SnsLinks;
  editable: boolean;
  preview?: boolean;
  onChange: (links: SnsLinks) => void;
}) {
  if (!editable) return <IconRow allowSamples={allowSamples} value={value} preview={preview ? 'page' : undefined} />;

  return (
    <>
      <IconRow allowSamples={allowSamples} value={value} preview="inline" />
      <div className={styles.editor}>
        {SNS_LINK_SERVICES.map(service => {
          const { id, name, hosts } = service;
          const url = value[id] ?? '';
          const sample = allowSamples && isProcomSampleUrl(url);
          const valid = sample || (validSnsUrl(service, url) && showLogo(id, url));
          return (
            <div key={id} className={styles.row}>
              {id === 'youtube' && !sample ? (
                <a className={styles.item} href={valid ? url : 'https://www.youtube.com/'}
                  target="_blank" rel="noopener noreferrer" title={name} aria-label={`${name}（新しいタブで開く）`}>
                  <ServiceIcon id={id} />
                </a>
              ) : (
                <span className={styles.item} title={name} role="img" aria-label={name}>
                  <ServiceIcon id={id} sample={sample} />
                </span>
              )}
              <label>
                {name}
                <input type="url" aria-label={name} placeholder={`https://${hosts[0]}/`} value={url}
                  aria-invalid={!!url && !valid}
                  onChange={event => onChange({ ...value, [id]: event.target.value.trim() })} />
              </label>
            </div>
          );
        })}
      </div>
    </>
  );
}
