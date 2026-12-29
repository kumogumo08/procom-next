import { normalizeSearchText } from './listing/searchText';

// 先頭が入力候補。関連職種は混ぜず、同じ肩書きの別表記だけをまとめる。
const groups = [
  ['YouTuber', 'ユーチューバー'],
  ['VTuber', 'ブイチューバー', 'バーチャルユーチューバー', 'Virtual YouTuber'],
  ['動画配信者', 'どうがはいしんしゃ', '動画ストリーマー', 'Video Streamer'],
  ['ライブ配信者', 'らいぶはいしんしゃ', 'Live Streamer'],
  ['ストリーマー', 'Streamer'],
  ['ゲーム実況者', 'げーむじっきょうしゃ', 'ゲームじっきょうしゃ'],
  ['動画編集者', 'どうがへんしゅうしゃ', 'Video Editor'],
  ['映像クリエイター', 'えいぞうくりえいたー', 'Video Creator'],
  ['TikToker', 'ティックトッカー'],
  ['歌手', 'かしゅ', 'シンガー', 'Singer'],
  ['シンガーソングライター', 'Singer-Songwriter'],
  ['作曲家', 'さっきょくか', 'Composer'],
  ['作詞家', 'さくしか', 'Lyricist'],
  ['音楽家', 'おんがくか', 'ミュージシャン', 'Musician'],
  ['ギタリスト', 'Guitarist'], ['ピアニスト', 'Pianist'],
  ['ドラマー', 'Drummer'], ['DJ', 'ディージェイ'],
  ['イラストレーター', 'Illustrator', 'イラストレータ'],
  ['漫画家', 'まんがか', 'マンガ家', 'Manga Artist'],
  ['絵師', 'えし'], ['画家', 'がか', 'Painter'],
  ['アニメーター', 'Animator'], ['グラフィックデザイナー', 'Graphic Designer'],
  ['ダンサー', 'Dancer'], ['モデル', 'Model'], ['アイドル', 'Idol'],
  ['俳優', 'はいゆう', 'Actor'], ['女優', 'じょゆう', 'Actress'],
  ['声優', 'せいゆう', 'Voice Actor'], ['お笑い芸人', 'おわらいげいにん', 'Comedian'],
  ['写真家', 'しゃしんか', 'フォトグラファー', 'Photographer'],
  ['カメラマン', 'Cameraman'], ['コスプレイヤー', 'Cosplayer'],
  ['エンジニア', 'Engineer'], ['プログラマー', 'プログラマ', 'Programmer'],
  ['ソフトウェアエンジニア', 'Software Engineer'],
  ['Webエンジニア', 'ウェブエンジニア', 'Web Engineer'],
  ['Webデザイナー', 'ウェブデザイナー', 'Web Designer'],
  ['データサイエンティスト', 'Data Scientist'],
  ['インフルエンサー', 'Influencer'], ['ブロガー', 'Blogger'],
  ['ライター', 'Writer'], ['ジャーナリスト', 'Journalist'],
  ['編集者', 'へんしゅうしゃ', 'Editor'], ['ポッドキャスター', 'Podcaster'],
  ['起業家', 'きぎょうか', 'Entrepreneur'], ['経営者', 'けいえいしゃ'],
  ['マーケター', 'Marketer'], ['コンサルタント', 'Consultant'],
  ['デザイナー', 'Designer'], ['クリエイター', 'Creator', 'クリエーター'],
  ['教師', 'きょうし', 'Teacher'], ['講師', 'こうし', 'Instructor'],
  ['家庭教師', 'かていきょうし', 'Private Tutor'], ['塾講師', 'じゅくこうし'],
  ['翻訳者', 'ほんやくしゃ', 'Translator'], ['通訳者', 'つうやくしゃ', 'Interpreter'],
];

function forms(word: string) {
  const hira = word.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const kata = word.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
  return [word, hira, kata].map(normalizeSearchText);
}

const dictionary = groups.map(words => ({
  label: words[0],
  keys: [...new Set(words.flatMap(forms))],
}));

export function titleSuggestions(input: string): string[] {
  const key = normalizeSearchText(input.normalize('NFKC'));
  return dictionary
    .filter(({ label, keys }) => input !== label && keys.some(k => k.startsWith(key)))
    .slice(0, 6)
    .map(({ label }) => label);
}

export function titleAliases(query: string): string[] {
  const key = normalizeSearchText(query.normalize('NFKC'));
  const group = dictionary.find(({ keys }) => keys.includes(key));
  return group ? group.keys.filter(k => k !== normalizeSearchText(query)) : [];
}

export function matchesTitleAlias(title: string, aliases: readonly string[]): boolean {
  const normalized = normalizeSearchText(title);
  return aliases.some(alias => {
    if (!/^[a-z]+$/.test(alias)) return normalized.includes(alias);
    // Actor と Reactor など、英単語の途中の偶然の一致は展開しない。
    return new RegExp('(?:^|[^a-z])' + alias.split('').join('[\\s-]*') + '(?![a-z])', 'i').test(title);
  });
}
