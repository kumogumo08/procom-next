import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';

export const metadata = landingMetadata(
  '/for/streamer',
  '配信者のプロフィール作成・配信予定まとめ｜Procom',
  '配信者のSNS、次回の配信予定、アーカイブ動画を無料でひとつに。ProcomのLIVE CALENDARでYouTube・ツイキャス・Twitchの配信予定をまとめてファンに案内できます。',
);

export default function StreamerPage() {
  return (
    <ProfileLanding
      related={['vtuber', 'sns', 'guide']}
      headline={['配信者のSNSと', '配信スケジュールを', 'ひとつのページに']}
      lead="「次はいつ、どこで配信する？」に、プロフィールのURLひとつで答えられます。配信先が曜日や企画で変わっても、ファンは同じページから予定を探せます。"
      preview={
        <figure className={styles.example}>
          <strong>LIVE CALENDAR</strong>
          <p className={styles.slot}><span>金曜 21:00 ・ YouTube</span>次回配信｜新作ゲームを初見プレイ</p>
          <p className={styles.slot}><span>土曜 14:00 ・ Twitch</span>視聴者参加型の対戦会</p>
          <p className={styles.slot}><span>日曜 22:00 ・ ツイキャス</span>週末の振り返り雑談</p>
          <figcaption>配信予定の掲載例です。日時と企画は架空のものです。</figcaption>
        </figure>
      }
      benefits={[
        { title: '告知が流れても予定を探せる', body: 'SNSの投稿を見逃した人も、プロフィールのカレンダーで配信日を選び、開始時刻と視聴先を確認できます。' },
        { title: '配信のない日も楽しめる', body: '次回の予定の下に前回のハイライトを掲載。シリーズの途中から参加する人も、これまでの展開を追えます。' },
      ]}
      features={[
        { title: 'LIVE CALENDAR', body: '次回配信のタイトル、開始日時、視聴リンクを手入力できます。参加型企画なら、説明欄に参加方法も書き添えられます。' },
        { title: '配信サービス連携', body: 'YouTube・ツイキャス・Twitchのうち、設定画面で連携できるサービスから公開予定を取り込めます。自動更新の提供状況はサービスごとに異なります。' },
        { title: 'アーカイブと短い動画', body: 'YouTubeで公開したアーカイブやTikTokの短い動画を掲載し、配信の雰囲気を伝えられます。' },
        { title: '当日のお知らせ', body: '時間変更などの速報を投稿するXへのリンクを掲載。自己紹介に「当日の変更はXでお知らせ」と書いておくと、確認先が伝わります。' },
      ]}
      pro="LIVE CALENDARと利用可能な配信サービスの連携は無料です。大型コラボや耐久配信までの残り時間を表示するカウントダウンはPRO限定です。"
      steps={[
        { title: '配信先をまとめる', body: '無料登録し、活動名と配信ジャンルを入力。告知用のSNSとLIVE CALENDARを追加します。' },
        { title: '次回の予定を載せる', body: 'カレンダーに日時と視聴リンクを入力するか、「配信サービス連携」で公開予定を取り込みます。' },
        { title: 'ファンに共有する', body: '公開ページで予定とリンク先を確認し、プロフィールのURLを固定ポストや配信の概要欄に貼ります。' },
      ]}
      faq={[
        { question: '配信サービスを連携しなくても使えますか？', answer: 'はい。手入力だけでも予定を掲載できます。配信枠を作る前に日時を載せ、あとで視聴リンクを追加することもできます。' },
        { question: 'YouTubeの配信予定が見つからないときは？', answer: 'YouTube連携が有効な場合は、連携設定の「自動取得されない配信予定を追加」から、連携したチャンネルの公開配信URLを入力できます。' },
        { question: '開始時刻の変更はすぐに反映されますか？', answer: '連携した予定は更新までに時間がかかることがあります。急な変更はSNSでもお知らせください。手入力した予定はカレンダーから編集できます。' },
      ]}
      closing="次の配信で、また会えるように"
    />
  );
}
