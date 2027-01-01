import design from '../../public/images/top/bento/design.webp';
import sns from '../../public/images/top/bento/sns.webp';
import schedule from '../../public/images/top/bento/schedule.webp';
import gallery from '../../public/images/top/bento/gallery.webp';
import shop from '../../public/images/top/bento/shop.webp';
import works from '../../public/images/top/bento/works.webp';
import countdown from '../../public/images/top/bento/countdown.webp';
import fans from '../../public/images/top/bento/fans.webp';
import mobile from '../../public/images/top/bento/mobile.webp';

export const BENTO_FEATURES = [
  {
    title: '自分だけのプロフィール',
    landing: 'examples',
    description: '好きなテーマを選び、必要なブロックを見せたい順に並べられます。',
    imageSrc: design,
  },
  {
    title: 'SNS・動画連携',
    landing: 'sns',
    description: 'SNSへのリンクとYouTube動画で、いつもの活動を紹介できます。',
    imageSrc: sns,
  },
  {
    title: '配信・イベントスケジュール',
    landing: 'streamer',
    description: '配信や出演の予定をカレンダーにまとめて、次に会える日をお知らせ。',
    imageSrc: schedule,
  },
  {
    title: '魅力が伝わるギャラリー',
    description: '作品に合うレイアウトを選んで、タップで細部まで見てもらえます。',
    imageSrc: gallery,
    proBlock: 'GalleryPro',
  },
  {
    title: '商品・グッズ紹介',
    description: '写真と価格を並べて、気になる商品からショップへ案内できます。',
    imageSrc: shop,
  },
  {
    title: '活動実績・ポートフォリオ',
    landing: 'influencer',
    description: '出演歴や制作実績を時系列で紹介し、依頼を考えている人に得意分野を伝えられます。',
    imageSrc: works,
  },
  {
    title: '大切な日をカウントダウン',
    description: 'ライブや新作公開までの時間を、ファンと一緒にカウントダウン。',
    imageSrc: countdown,
    proBlock: 'Countdown',
  },
  {
    title: 'ファンとのつながり',
    description: '「推す！」ボタンで、ファンからの応援が数字で見えます。',
    imageSrc: fans,
  },
  {
    title: 'スマホで簡単編集',
    landing: 'guide',
    description: '外出先でもスマホからブロックを追加して、最新情報を届けられます。',
    imageSrc: mobile,
  },
] as const;
