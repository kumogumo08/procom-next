import { BLOCK_DESCRIPTIONS } from '@/lib/blockAddCategories';
import { BLOCK_LABELS, FREE_BLOCK_LIMIT } from '@/lib/blockLayout';
import { COUNTDOWN_IDS, isCountdown } from '@/lib/countdown';
import { FAQ_LIMIT } from '@/lib/faq';
import { GALLERY_LAYOUTS, GALLERY_LIMIT } from '@/lib/galleryPro';
import { MAX_PHOTO_BOARD_ITEMS, PHOTO_BOARD_THEMES } from '@/lib/photoBoard';
import { MUSIC_SERVICES, TRACK_LIMIT } from '@/lib/musicPro';
import { PRO_BLOCKS } from '@/lib/proBlocks';
import { SERVICE_LIMIT, SERVICE_THEMES } from '@/lib/serviceMenu';

import styles from './landing.module.css';
import photos from './photography.module.css';

// 同じ機能の配置枠は、紹介と比較の両方で1種類として扱う。
const blocks = [...new Set(PRO_BLOCKS.map(id => isCountdown(id) ? COUNTDOWN_IDS[0] : id))];

function PhotoBoard() {
  return (
    <div className={styles.board}>
      <div><i className={photos.photo} />Live!</div>
      <div><i className={`${photos.photo} ${styles.stage}`} />Tokyo</div>
      <div><i className={`${photos.photo} ${styles.flower}`} />Day off</div>
    </div>
  );
}

function Gallery() {
  return (
    <div className={styles.gallery}>
      <i className={`${photos.photo} ${styles.sea}`} />
      <i className={`${photos.photo} ${styles.flower}`} />
      <i className={`${photos.photo} ${styles.stage}`} />
      <div><small>EXHIBITION</small>Afterglow</div>
    </div>
  );
}

function Questions() {
  return (
    <div className={styles.faq}>
      <b>FAQ</b> よくある質問
      <div>撮影はできますか？</div>
      <div>グッズの販売は？</div>
    </div>
  );
}

function Countdown() {
  return (
    <div className={styles.countdown}>
      <small>COUNTDOWN</small>
      <strong>ワンマンライブまで</strong>
      <div>
        {['日', '時', '分', '秒'].map((unit, index) => (
          <span key={unit}><b>{['12', '08', '35', '46'][index]}</b>{unit}</span>
        ))}
      </div>
    </div>
  );
}

function ServiceMenuExample() {
  return (
    <div className={styles.service}>
      <span>● 受付中</span>
      <b>楽曲制作</b>
      <strong>30,000円〜</strong>
      <small>納期目安　3週間</small>
      <div>制作を依頼する　↗</div>
    </div>
  );
}

function MusicExample() {
  return (
    <div className={styles.service}>
      <span>♫ TRACK 01</span>
      <b>Summer night</b>
      <small>▶ YouTube動画で試聴</small>
      <div>聴く ↗　 購入する ↗</div>
    </div>
  );
}

const examples = {
  MusicPro: { Preview: MusicExample, limit: `最大${TRACK_LIMIT}件・${MUSIC_SERVICES.length}サービス` },
  ServiceMenu: { Preview: ServiceMenuExample, limit: `最大${SERVICE_LIMIT}件・${SERVICE_THEMES.length}テーマ` },
  PhotoBoard: { Preview: PhotoBoard, limit: `最大${MAX_PHOTO_BOARD_ITEMS}枚・${PHOTO_BOARD_THEMES.length}テーマ` },
  GalleryPro: { Preview: Gallery, limit: `最大${GALLERY_LIMIT}枚・${GALLERY_LAYOUTS.length}形式` },
  FAQ: { Preview: Questions, limit: `最大${FAQ_LIMIT}問` },
  Countdown: { Preview: Countdown, limit: `最大${COUNTDOWN_IDS.length}件` },
} satisfies Record<typeof blocks[number], { Preview: () => React.ReactNode; limit: string }>;

export function HeroArtwork() {
  return (
    <div className={styles.art} aria-hidden="true">
      <div className={styles.portrait}><i className={photos.photo} /></div>
      <div className={styles.print}><i className={`${photos.photo} ${styles.sea}`} />Summer night</div>
      <Countdown />
      <svg viewBox="0 0 480 360" fill="currentColor">
        <path d="M60 54q2 19 19 21-17 2-19 21-2-19-19-21 17-2 19-21M86 45q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M454 310q2 17 17 19-15 2-17 19-2-17-17-19 15-2 17-19" />
      </svg>
    </div>
  );
}

export function Benefits() {
  return (
    <section className={styles.benefits} aria-label="PROの主なメリット">
      {[
        ['配置数無制限', 'ブロックの総数に上限なし', 'M12 12C9 8 7.5 7 5.5 7a5 5 0 0 0 0 10C10 17 14 7 18.5 7a5 5 0 0 1 0 10c-2 0-3.5-1-6.5-5Z'],
        ['限定ブロック', 'PRO限定ブロックがすべて使える', 'M3 3h7v7H3zM3 14h7v7H3zM14 14h7v7h-7zM17.5 2v9M13 6.5h9'],
        ['広がる表現', '作品に合うテーマや配置を選択', 'M3 15v6h6L21 9l-6-6L3 15Zm9-9 6 6M3 15l6 6M3 3v6M0 6h6M19 16v6M16 19h6'],
      ].map(([title, detail, path]) => (
        <div key={title}>
          <svg aria-hidden="true" width="34" height="34" viewBox="-1 -1 26 26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={path} />
          </svg>
          <h2>{title}</h2>
          <p>{detail}</p>
        </div>
      ))}
    </section>
  );
}

export function BlockShowcase() {
  return (
    <section className={styles.showcase}>
      <h2 className={styles.heading}>PRO限定ブロック</h2>
      <div className={styles.cards}>
        {blocks.map(id => {
          const { Preview } = examples[id];
          return (
            <article key={id}>
              <div className={styles.sample} aria-hidden="true"><Preview /></div>
              <h3>{BLOCK_LABELS[id]}</h3>
              <p>{BLOCK_DESCRIPTIONS[id]}</p>
            </article>
          );
        })}
      </div>
      <p className={styles.upcoming}>
        <span>PRO限定ブロックは今後も順次追加予定。</span>
        <span>あなたの活動をもっと自由に、<span>もっと魅力的に。</span></span>
      </p>
    </section>
  );
}

export function Comparison() {
  return (
    <section className={styles.compare}>
      <h2 className={styles.heading} id="plans">FREEとPROの違い</h2>
      <table aria-labelledby="plans">
        <thead>
          <tr><th scope="col">機能</th><th scope="col">FREE</th><th scope="col">PRO</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">デザイン</th><td>基本6テーマ・PRO試着</td><td>限定テーマ・背景色・グラデーション・背景画像・ブロックの透明度と角丸</td></tr>
          <tr><th scope="row">ブロック配置数</th><td>最大{FREE_BLOCK_LIMIT}個</td><td>無制限</td></tr>
          <tr><th scope="row">通常ブロック</th><td>利用可</td><td>利用可</td></tr>
          {blocks.map(id => (
            <tr key={id}>
              <th scope="row">{BLOCK_LABELS[id]}</th>
              <td><span aria-hidden="true">—</span><span className="sr-only">利用不可</span></td>
              <td>{examples[id].limit}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>PROで無制限になるのは、配置できるブロックの総数です。各ブロックの掲載数や設置数には個別の上限があります。PROの利用資格を失うと、限定ブロックの公開・編集は停止します。デザインは無料テーマに戻り、再加入するとPRO設定と背景画像が復元されます。保存済みのデータは残ります。</p>
    </section>
  );
}
