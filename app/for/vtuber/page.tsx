import Image from 'next/image';
import Link from 'next/link';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';
import luna from '../../../public/images/top/vtuber.webp';

export const metadata = landingMetadata(
  '/for/vtuber',
  'VTuberのプロフィールサイトを無料作成｜Procom',
  'VTuberの自己紹介、配信予定、歌ってみた動画、グッズを無料のプロフィールサイトに。プロコムるなの作例を参考に、イラストの見せ方や記念配信の告知方法を紹介します。',
);

export default function VtuberPage() {
  return (
    <ProfileLanding
      related={['streamer', 'examples', 'sns']}
      headline={['VTuberの活動を', 'まとめる、あなただけの', 'プロフィールサイト']}
      lead="初めて会う人には挨拶とおすすめの一本を。いつものリスナーには次の歌枠や新作グッズを。あなたの世界観が伝わるページを作れます。"
      preview={
        <figure className={styles.example}>
          <div className={styles.character}>
            <Image src={luna} alt="紫の衣装でステージに立つVTuber、プロコムるな" priority unoptimized />
            <div>
              <strong>プロコムるな</strong>
              <p>こんるな！ 月から遊びに来たプロコムるなです。金曜の夜は歌枠、日曜はみんなとゲームで遊んでいます。</p>
            </div>
          </div>
          <figcaption>自己紹介の文例です。サンプルページでは一部にPRO機能を使用しています。</figcaption>
          <Link href="/user/iyxnODECexagLyE3Fzejuqkejzj1" prefetch={false}>プロコムるなのプロフィールを見る →</Link>
        </figure>
      }
      benefits={[
        { title: '初見さんに最初の一本を届ける', body: '自己紹介のすぐ下に、声の雰囲気が伝わる歌ってみた動画や、普段のやり取りがわかる切り抜きを置けます。' },
        { title: '記念日の楽しみを一か所に', body: '周年配信の予定に合わせて、描き下ろしイラストの告知や記念グッズの販売先をまとめられます。' },
      ]}
      features={[
        { title: '自己紹介と配信予定', body: '挨拶やファンネーム、配信タグを自己紹介に書き、LIVE CALENDARに歌枠やコラボの日時とリンクを掲載できます。' },
        { title: '歌ってみた・切り抜き動画', body: 'YouTubeの動画を埋め込んで、デビュー配信の見どころや新しいカバー曲をページ上で楽しんでもらえます。' },
        { title: 'イラストを使った告知', body: '新衣装のイラストをバナーにして、お披露目配信の待機所や詳細を載せた告知ページへ案内できます。' },
        { title: 'オリジナルグッズ', body: 'アクリルスタンドや記念ボイスの画像と価格を並べ、購入できるショップへ案内できます。' },
      ]}
      pro="PRO限定のギャラリーで歴代の衣装やキービジュアルを展示できます。カウントダウンもPRO限定で、デビューや周年ライブの開始までの残り時間を表示できます。"
      steps={[
        { title: 'キャラクターを紹介する', body: '無料登録したら、活動名、挨拶、よく配信するジャンルを入力。衣装の色に合うテーマを選びます。' },
        { title: '見てほしい順に並べる', body: 'デビュー前なら初配信の予定を先頭に。配信後は自己紹介動画や次回の予定を上に移します。' },
        { title: 'リスナーに知らせる', body: '公開したプロフィールのURLをXの固定ポストやYouTubeの概要欄に載せます。' },
      ]}
      faq={[
        { question: 'デビュー前で動画がなくても作れますか？', answer: 'はい。自己紹介とSNSリンクから始めて、初配信の日程が決まったらカレンダーに追加できます。' },
        { question: 'イラストを載せるにはPROが必要ですか？', answer: '画像付きバナーは無料で使えます。複数のイラストをギャラリー形式で展示する機能はPRO限定です。' },
        { question: '無料でも記念配信を告知できますか？', answer: 'はい。LIVE CALENDARに日時と視聴先を掲載できます。開始までの残り時間も表示したい場合は、PROのカウントダウンを使えます。' },
      ]}
      closing="あなたの世界へ、リスナーを迎えよう"
    />
  );
}
