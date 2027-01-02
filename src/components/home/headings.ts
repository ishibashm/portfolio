/**
 * ホームの見出しの書体と大きさ。同じ階層なら、どの札でも同じにする。
 *
 * 以前は札ごとに書いていて、h2 に明朝とゴシックが混ざり、大きさも 12〜20px
 * だった（2027-01-03）。見た目のために h2 と h3 を入れ替えず、階層はそのまま
 * で、ここの 2 つを使う。
 */
export const HOME_H2 =
  "font-serif text-lg font-bold leading-snug text-ink md:text-xl";
export const HOME_H3 = "font-serif text-base font-bold leading-snug text-ink";
