// Traditional Chinese characters → Simplified, for the characters in the Mandarin course.
// Whisper often writes Mandarin in Traditional characters (謝謝 for 谢谢), and the course is in
// Simplified, so what was heard is converted before it's compared.
//
// Generated from OpenCC's conversion tables (Apache 2.0, via opencc-js, MIT): every Traditional form
// (Taiwan, Hong Kong and general) of each character used in src/lib/languages/mandarin.ts. Only those
// characters matter: any other character can't be part of a right answer anyway.
// To regenerate after changing the Mandarin words, see CHANGELOG 1.17.3.
const TRAD = '業兩個箇為爲麼麽樂習書買親從們價會傘傷兒剋關興寫沖衝準涼幾齣颳醫韆單廳厠廁廚發髮衹隻喫後嚮曏嗎聽週迴園國圖場壞備頭夾袷媽嬰學寶傢賓對嵗歲師幫乾幹榦牀開卹戶擾枴柺據舊時機來盃樹樣歡氣漢湯沒灘點煩熱愛爺獅豬貓翫現電鹽眞禮筆醣係繫紅紙纍結給綠緑腦腳蘋葯藥營藍襯襪褲見覺計認識話語說説請讀課誰謝賬貴賀車轉邊過運這遠連裏裡鋼鈅鑰錢鉛銀鏡門問間陽難麪麫麵風飯飽餓舘館馬魚鳥雞鷄黃'
const SIMP = '业两个个为为么么乐习书买亲从们价会伞伤儿克关兴写冲冲准凉几出刮医千单厅厕厕厨发发只只吃后向向吗听周回园国图场坏备头夹夹妈婴学宝家宾对岁岁师帮干干干床开恤户扰拐拐据旧时机来杯树样欢气汉汤没滩点烦热爱爷狮猪猫玩现电盐真礼笔糖系系红纸累结给绿绿脑脚苹药药营蓝衬袜裤见觉计认识话语说说请读课谁谢账贵贺车转边过运这远连里里钢钥钥钱铅银镜门问间阳难面面面风饭饱饿馆馆马鱼鸟鸡鸡黄'

const MAP = new Map<string, string>()
for (let i = 0; i < TRAD.length; i++) MAP.set(TRAD[i], SIMP[i])

/** The same text with Traditional characters turned into the course's Simplified ones. */
export const toSimplified = (s: string) => s.replace(/\p{Script=Han}/gu, (c) => MAP.get(c) ?? c)
