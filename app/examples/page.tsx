import Image from 'next/image';
import Link from 'next/link';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';
import { designBackground, freeThemes, preset, proThemes, themes } from '@/lib/profileDesign';

export const metadata = landingMetadata(
  '/examples',
  'おしゃれなプロフィールサイトのデザイン・作成見本｜Procom',
  'Procomのプロフィールサイトを職業別の作成見本で比較。VTuber、ハンドメイド作家、ダンサーの実例から、無料テーマの選び方とPRO限定のデザイン設定を紹介します。',
);

const samples = [
  { name: 'プロコムるな', role: 'VTuber', image: 'vtuber', uid: 'iyxnODECexagLyE3Fzejuqkejzj1' },
  { name: '花森こはる', role: '作家', image: 'handmade', uid: 'iDDqrFLRPMOpeHOUuFaFGtjMQtR2' },
  { name: 'RINA KAI', role: 'ダンサー', image: 'dancer', uid: 'Lnw47xgE39Sy7pTYuPZSmmdch212' },
];

function DesignExamples() {
  return (
    <figure className={styles.example}>
      <strong>職業別のプロフィール見本</strong>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        {samples.map(({ name, role, image, uid }) => (
          <Link key={uid} href={`/user/${uid}`} prefetch={false}>
            <Image src={`/images/top/${image}.webp`} alt={role} width={160} height={200} priority unoptimized className="mb-2 w-full rounded-xl" />
            {name}
          </Link>
        ))}
      </div>
      {[freeThemes, proThemes].map(group => (
        <div key={group[0]} className="mt-5">
          <p className="text-sm font-bold">{group === freeThemes ? '無料' : 'PRO限定'}テーマの配色</p>
          <ul className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
            {group.map(theme => (
              <li key={theme}>
                <span className="mb-1 block h-6 rounded-md border border-black/10" style={{ background: designBackground(preset(theme)) }} />
                {themes[theme][0]}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <figcaption>写真から架空の人物の作成見本を開けます。一部にPRO機能を使用しています。</figcaption>
    </figure>
  );
}

export default function ExamplesPage() {
  return (
    <ProfileLanding
      related={['guide', 'handmade', 'dancer']}
      headline={['おしゃれな', 'プロフィールサイトの', 'デザイン見本']}
      lead="作品の色を引き立てる背景や、動画を主役にする並べ方。3人のプロフィールを見比べて、自分の活動に合うデザインを探してみましょう。"
      preview={<DesignExamples />}
      benefits={[
        { title: '写真と背景の相性を比べられる', body: '花森こはるの見本では、作品写真と背景の色に注目。淡い色の雑貨なら、背景も近い色でまとめると素材の質感が引き立ちます。' },
        { title: '活動に合う配置がわかる', body: 'プロコムるなの配信予定と、RINA KAIの出演実績を見比べてみましょう。次の予定と過去の仕事、どちらを先に見せたいかで並べ方が変わります。' },
      ]}
      features={[
        { title: '写真を主役にする白とベージュ', body: '「スタンダード」は白を基調に写真の色を際立たせます。「ミルクティー」は木や布の写真となじむ暖かなベージュです。' },
        { title: '軽やかな青と緑', body: '「青空」は透明感のある水色。「ミント」は淡い緑色で、屋外の写真や植物のイラストにも合わせやすい配色です。' },
        { title: 'やわらかなピンクと紫', body: '「さくら」は淡いピンク、「ライラック」は薄紫。アイコンや衣装の差し色に合わせると、ページ全体に統一感が出ます。' },
        { title: '見せたい順にブロックを配置', body: '動画を見てほしいなら自己紹介の直後にYouTubeを、作品を購入してほしいなら上部に商品ギャラリーを配置できます。' },
      ]}
      pro={`基本の${freeThemes.length}テーマに加えて、星空をイメージしたSTARRY NIGHTや黒と金を使ったLUXURY GOLDなど、${proThemes.length}種類の限定テーマを選べます。背景画像やブロックの角の丸みも設定できます。`}
      steps={[
        { title: '見本から主役を決める', body: '写真、動画、予定のうち、訪れた人に最初に見てほしいものをひとつ選びます。' },
        { title: 'テーマを合わせる', body: 'プロフィールの「デザイン設定」を開き、写真やイラストに使われている色に近いテーマを試します。' },
        { title: 'スマホで仕上げる', body: '「プレビュー」で文字の読みやすさとリンクの位置を確認し、変更を保存します。' },
      ]}
      faq={[
        { question: '無料でも背景の色を変えられますか？', answer: 'はい。基本テーマを切り替えると背景の配色も変わります。好きな色の指定や背景画像の設定はPRO限定です。' },
        { question: '「さくら」と「SAKURA」は同じテーマですか？', answer: '別のテーマです。ひらがなの「さくら」は無料の基本テーマ、英字の「SAKURA」はPRO限定の装飾付きテーマです。' },
      ]}
      closing="好きな配色で、あなたの活動を紹介しよう"
    />
  );
}
