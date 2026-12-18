// Explanations of the 37 Zhuyin (bopomofo) sounds for the popup's pronunciation guide,
// and the unique sounds of a word's readings. Each sound is described on its own, not
// how it blends with its neighbours; `notes` covers the common exceptions. Plain script
// exposing globalThis.ZhBopomofo. Depends on ZhPinyin.
//
// TODO: curated audio for each sound (a speak button per card, like the existing ones).
// Soniox can't be used: it mangles single syllables, and a lone sound such as ㄅ isn't
// a syllable at all. The clips will be recorded once, hardcoded and shipped with the
// extension instead of synthesised on demand. See TODO.md.
(() => {
  // Fields: sym, pinyin (how pinyin spells it), ipa, place (where it's made), aspiration
  // ('aspirated' | 'unaspirated' | null for sounds where it doesn't apply), hint (one
  // line for the collapsed card), mouth (tongue and lips), english (closest English
  // sound), differs (how it differs from that), confuse ([[sym, why]]), notes (edge cases
  // and exceptions), example ({ word, pinyin }, same characters in both scripts).
  const SOUNDS = [
    // --- Initials -----------------------------------------------------------
    {
      sym: 'ㄅ', pinyin: 'b', ipa: 'p', place: 'Lips', aspiration: 'unaspirated',
      hint: 'like the p in “spin”, no puff of air',
      mouth: 'Close both lips, then open them without letting a puff of air out. The vocal cords don’t vibrate.',
      english: 'The p in “spin” (not the p in “pin”, which has a puff of air).',
      differs: 'English speakers hear it as b, but English b is voiced and ㄅ isn’t. Hold a sheet of paper in front of your lips: it shouldn’t move.',
      confuse: [['ㄆ', 'same lips, but with a strong puff of air']],
      notes: [],
      example: { word: '爸', pinyin: 'ba4' },
    },
    {
      sym: 'ㄆ', pinyin: 'p', ipa: 'pʰ', place: 'Lips', aspiration: 'aspirated',
      hint: 'like the p in “pin”, with a strong puff of air',
      mouth: 'Close both lips, then open them with a strong puff of air.',
      english: 'The p in “pin”, with an even stronger puff.',
      differs: 'Mandarin tells ㄅ and ㄆ apart by the puff of air, not by voicing. Exaggerate it: a sheet of paper in front of your lips should flutter.',
      confuse: [['ㄅ', 'same lips, no puff of air']],
      notes: [],
      example: { word: '怕', pinyin: 'pa4' },
    },
    {
      sym: 'ㄇ', pinyin: 'm', ipa: 'm', place: 'Lips', aspiration: null,
      hint: 'like the m in “map”',
      mouth: 'Close the lips and let the air out through the nose.',
      english: 'The m in “map”.',
      differs: 'Practically the same as English.',
      confuse: [],
      notes: ['ㄇ only starts syllables: Mandarin has no syllable ending in -m.'],
      example: { word: '米', pinyin: 'mi3' },
    },
    {
      sym: 'ㄈ', pinyin: 'f', ipa: 'f', place: 'Teeth and lip', aspiration: null,
      hint: 'like the f in “far”',
      mouth: 'Rest the upper teeth lightly on the lower lip and blow air through.',
      english: 'The f in “far”.',
      differs: 'The same as English.',
      confuse: [],
      notes: ['In ㄈㄛ (pinyin fo) there is a short w glide: “fwo”.'],
      example: { word: '法', pinyin: 'fa3' },
    },
    {
      sym: 'ㄉ', pinyin: 'd', ipa: 't', place: 'Tongue tip', aspiration: 'unaspirated',
      hint: 'like the t in “stop”, no puff of air',
      mouth: 'Press the tongue tip against the ridge behind the upper teeth, then release it without a puff of air.',
      english: 'The t in “stop” (not the t in “top”, which has a puff of air).',
      differs: 'Sounds like d to English ears, but it’s voiceless. Never the soft, flapped t of American “water”.',
      confuse: [['ㄊ', 'same tongue position, with a strong puff of air']],
      notes: [],
      example: { word: '大', pinyin: 'da4' },
    },
    {
      sym: 'ㄊ', pinyin: 't', ipa: 'tʰ', place: 'Tongue tip', aspiration: 'aspirated',
      hint: 'like the t in “top”, with a strong puff of air',
      mouth: 'Press the tongue tip against the ridge behind the upper teeth, then release it with a strong puff of air.',
      english: 'The t in “top”, with an even stronger puff.',
      differs: 'The puff of air is what makes it ㄊ rather than ㄉ, so don’t hold back.',
      confuse: [['ㄉ', 'same tongue position, no puff of air']],
      notes: [],
      example: { word: '他', pinyin: 'ta1' },
    },
    {
      sym: 'ㄋ', pinyin: 'n', ipa: 'n', place: 'Tongue tip', aspiration: null,
      hint: 'like the n in “no”',
      mouth: 'Press the tongue tip against the ridge behind the upper teeth and let the air out through the nose.',
      english: 'The n in “no”.',
      differs: 'The same as English.',
      confuse: [['ㄌ', 'some southern speakers mix the two up (牛 niú and 刘 liú)']],
      notes: ['ㄋ only starts syllables. A final -n belongs to ㄢ or ㄣ instead.'],
      example: { word: '你', pinyin: 'ni3' },
    },
    {
      sym: 'ㄌ', pinyin: 'l', ipa: 'l', place: 'Tongue tip', aspiration: null,
      hint: 'like the l in “leaf”',
      mouth: 'Touch the tongue tip to the ridge behind the upper teeth and let the air flow around the sides of the tongue.',
      english: 'The “light” l at the start of “leaf”.',
      differs: 'Never the “dark” l at the end of “full” or in “milk”: ㄌ only starts syllables.',
      confuse: [['ㄋ', 'some southern speakers mix the two up'], ['ㄖ', 'tongue tip curled back, with some friction']],
      notes: [],
      example: { word: '老', pinyin: 'lao3' },
    },
    {
      sym: 'ㄍ', pinyin: 'g', ipa: 'k', place: 'Back of the tongue', aspiration: 'unaspirated',
      hint: 'like the k in “skin”, no puff of air',
      mouth: 'Raise the back of the tongue against the soft palate, then release it without a puff of air.',
      english: 'The k in “skin” (not the k in “kin”, which has a puff of air).',
      differs: 'Sounds like g to English ears, but it’s voiceless.',
      confuse: [['ㄎ', 'same tongue position, with a strong puff of air']],
      notes: [],
      example: { word: '哥', pinyin: 'ge1' },
    },
    {
      sym: 'ㄎ', pinyin: 'k', ipa: 'kʰ', place: 'Back of the tongue', aspiration: 'aspirated',
      hint: 'like the k in “kin”, with a strong puff of air',
      mouth: 'Raise the back of the tongue against the soft palate, then release it with a strong puff of air.',
      english: 'The k in “kin”, with an even stronger puff.',
      differs: 'Exaggerate the puff of air to keep it apart from ㄍ.',
      confuse: [['ㄍ', 'same tongue position, no puff of air']],
      notes: [],
      example: { word: '看', pinyin: 'kan4' },
    },
    {
      sym: 'ㄏ', pinyin: 'h', ipa: 'x', place: 'Back of the tongue', aspiration: null,
      hint: 'between the h in “hot” and the ch in “loch”',
      mouth: 'Raise the back of the tongue close to the soft palate without touching it, and push air through the gap so it rasps a little.',
      english: 'Between the h in “hot” and the ch in Scottish “loch” or German “Bach”.',
      differs: 'English h is only breath; ㄏ has audible friction at the back of the mouth. Many speakers in Taiwan say it softer, closer to English h.',
      confuse: [],
      notes: [],
      example: { word: '好', pinyin: 'hao3' },
    },
    {
      sym: 'ㄐ', pinyin: 'j', ipa: 'tɕ', place: 'Front of the tongue', aspiration: 'unaspirated',
      hint: 'like a soft j in “jeep”, tongue tip down, no puff of air',
      mouth: 'Put the tongue tip down behind the lower teeth and press the front of the tongue against the hard palate. Release it into a hiss without a puff of air. Lips spread, as in a smile.',
      english: 'Between the j in “jeep” and the ch in “cheap”.',
      differs: 'English j and ch use the tongue tip and push the lips forward; ㄐ keeps the tip down and the lips spread. It’s voiceless, with no puff of air.',
      confuse: [['ㄑ', 'same position, with a strong puff of air'], ['ㄓ', 'tongue tip curled up and back'], ['ㄗ', 'tongue tip against the teeth']],
      notes: [
        'ㄐ, ㄑ and ㄒ are only ever followed by ㄧ or ㄩ.',
        'Pinyin writes ju, jue, juan, jun, but the vowel is ㄩ (ü), not ㄨ: 句 jù is ㄐㄩˋ.',
      ],
      example: { word: '家', pinyin: 'jia1' },
    },
    {
      sym: 'ㄑ', pinyin: 'q', ipa: 'tɕʰ', place: 'Front of the tongue', aspiration: 'aspirated',
      hint: 'like the ch in “cheese”, tongue tip down, strong puff of air',
      mouth: 'Same position as ㄐ: tongue tip down behind the lower teeth, front of the tongue against the hard palate, lips spread. Release it with a strong puff of air.',
      english: 'The ch in “cheese”, said with a smile and more air.',
      differs: 'Pinyin q has nothing to do with English q (“kw”). Keep the tongue tip down and the lips spread.',
      confuse: [['ㄐ', 'same position, no puff of air'], ['ㄔ', 'tongue tip curled up and back'], ['ㄘ', 'tongue tip against the teeth']],
      notes: [
        'Only followed by ㄧ or ㄩ. Pinyin qu is ㄑㄩ: 去 qù is ㄑㄩˋ, with ü, not u.',
      ],
      example: { word: '去', pinyin: 'qu4' },
    },
    {
      sym: 'ㄒ', pinyin: 'x', ipa: 'ɕ', place: 'Front of the tongue', aspiration: null,
      hint: 'between the s in “see” and the sh in “she”',
      mouth: 'Same position as ㄐ, but without contact: the air hisses through the narrow gap between the front of the tongue and the hard palate. Tongue tip down, lips spread.',
      english: 'Between the s in “see” and the sh in “she”.',
      differs: 'Pinyin x is never “ks” or “z”. English sh pushes the lips forward; ㄒ keeps them spread.',
      confuse: [['ㄕ', 'tongue tip curled up and back'], ['ㄙ', 'hiss at the tongue tip, behind the teeth']],
      notes: ['Only followed by ㄧ or ㄩ. Pinyin xu is ㄒㄩ, with ü, not u.'],
      example: { word: '小', pinyin: 'xiao3' },
    },
    {
      sym: 'ㄓ', pinyin: 'zh', ipa: 'ʈʂ', place: 'Tongue tip curled back', aspiration: 'unaspirated',
      hint: 'like the j in “judge”, tongue curled back, no puff of air',
      mouth: 'Curl the tongue tip up and back so it touches the roof of the mouth just behind the ridge behind the upper teeth. Release it into a hiss without a puff of air.',
      english: 'The j in “judge”, with the tongue tip further back.',
      differs: 'Voiceless and with no puff of air. The tongue sits further back than for English j, and the lips stay relaxed.',
      confuse: [['ㄗ', 'tongue tip against the teeth, not curled back'], ['ㄐ', 'tongue tip down, front of the tongue raised'], ['ㄔ', 'same position, with a strong puff of air']],
      notes: [
        'ㄓ alone (pinyin zhi) is a whole syllable with no written vowel: hold the ㄓ position and let the voice buzz through it, a bit like a growled “r”. The pinyin i here is not ㄧ (“ee”).',
        'Many speakers in Taiwan and southern China don’t curl the tongue, so ㄓ sounds like ㄗ.',
      ],
      example: { word: '知', pinyin: 'zhi1' },
    },
    {
      sym: 'ㄔ', pinyin: 'ch', ipa: 'ʈʂʰ', place: 'Tongue tip curled back', aspiration: 'aspirated',
      hint: 'like the ch in “church”, tongue curled back, strong puff of air',
      mouth: 'Same position as ㄓ, tongue tip curled up and back. Release it with a strong puff of air.',
      english: 'The ch in “church”, with the tongue tip further back and more air.',
      differs: 'English ch pushes the lips forward and keeps the tongue further front.',
      confuse: [['ㄓ', 'same position, no puff of air'], ['ㄘ', 'tongue tip against the teeth'], ['ㄑ', 'tongue tip down, front of the tongue raised']],
      notes: [
        'ㄔ alone (pinyin chi) has no written vowel: hold the ㄔ position and let the voice buzz. Not “chee”.',
        'Many speakers in Taiwan and southern China say it like ㄘ.',
      ],
      example: { word: '吃', pinyin: 'chi1' },
    },
    {
      sym: 'ㄕ', pinyin: 'sh', ipa: 'ʂ', place: 'Tongue tip curled back', aspiration: null,
      hint: 'like the sh in “shoe”, tongue curled back',
      mouth: 'Curl the tongue tip up and back towards the roof of the mouth without touching it, and let the air hiss through.',
      english: 'The sh in “shoe”, with the tongue tip further back.',
      differs: 'Lips relaxed rather than pushed forward, and the tongue further back, which gives it a darker hiss.',
      confuse: [['ㄒ', 'tongue tip down, lips spread'], ['ㄙ', 'hiss at the tongue tip, behind the teeth']],
      notes: [
        'ㄕ alone (pinyin shi) has no written vowel: hold the ㄕ position and let the voice buzz, close to “shr”. Not “she”.',
        'Many speakers in Taiwan and southern China say it like ㄙ.',
      ],
      example: { word: '是', pinyin: 'shi4' },
    },
    {
      sym: 'ㄖ', pinyin: 'r', ipa: 'ʐ', place: 'Tongue tip curled back', aspiration: null,
      hint: 'between the r in “run” and the s in “measure”',
      mouth: 'Same tongue position as ㄕ, but voiced: the vocal cords buzz. Some speakers add a light hiss, others hardly any.',
      english: 'Between the r in “run” and the s in “measure”.',
      differs: 'Unlike English r, the lips aren’t rounded and the tongue tip points up towards the roof of the mouth.',
      confuse: [['ㄌ', 'tongue tip touches, air flows around the sides'], ['ㄦ', 'a vowel of its own, not a consonant']],
      notes: ['ㄖ alone (pinyin ri) has no written vowel: hold the ㄖ position and let the voice buzz. Not “ree”.'],
      example: { word: '日', pinyin: 'ri4' },
    },
    {
      sym: 'ㄗ', pinyin: 'z', ipa: 'ts', place: 'Tongue tip at the teeth', aspiration: 'unaspirated',
      hint: 'like the ds in “kids”, but voiceless, no puff of air',
      mouth: 'Press the tongue tip against the back of the upper front teeth, then release it into an s, without a puff of air.',
      english: 'The ts in “cats”, or the ds in “kids” without voice.',
      differs: 'Not the English z, which buzzes: ㄗ is a ts sound with no puff of air.',
      confuse: [['ㄘ', 'same position, with a strong puff of air'], ['ㄓ', 'tongue tip curled back'], ['ㄐ', 'tongue tip down, front of the tongue raised']],
      notes: ['ㄗ alone (pinyin zi) has no written vowel: keep the tongue near the teeth and let the voice buzz, like a stretched-out “dz”. Not “zee”.'],
      example: { word: '字', pinyin: 'zi4' },
    },
    {
      sym: 'ㄘ', pinyin: 'c', ipa: 'tsʰ', place: 'Tongue tip at the teeth', aspiration: 'aspirated',
      hint: 'like the ts in “cats”, with a strong puff of air',
      mouth: 'Same position as ㄗ, tongue tip against the back of the upper front teeth. Release it with a strong puff of air.',
      english: 'The ts in “cats”, followed by a strong puff of air.',
      differs: 'Pinyin c is never k or s. English has ts only at the end of words; ㄘ starts syllables.',
      confuse: [['ㄗ', 'same position, no puff of air'], ['ㄔ', 'tongue tip curled back']],
      notes: ['ㄘ alone (pinyin ci) has no written vowel: keep the tongue near the teeth and let the voice buzz. Not “see”.'],
      example: { word: '次', pinyin: 'ci4' },
    },
    {
      sym: 'ㄙ', pinyin: 's', ipa: 's', place: 'Tongue tip at the teeth', aspiration: null,
      hint: 'like the s in “sun”',
      mouth: 'Bring the tongue tip close to the back of the upper front teeth and let the air hiss through.',
      english: 'The s in “sun”.',
      differs: 'The same as English.',
      confuse: [['ㄕ', 'tongue tip curled back'], ['ㄒ', 'tongue tip down, lips spread']],
      notes: ['ㄙ alone (pinyin si) has no written vowel: keep the tongue near the teeth and let the voice buzz, like a long “sz”. Not “see”.'],
      example: { word: '四', pinyin: 'si4' },
    },

    // --- Medials ------------------------------------------------------------
    {
      sym: 'ㄧ', pinyin: 'i, y, yi', ipa: 'i', place: 'Vowel or glide', aspiration: null,
      hint: 'like the ee in “see”',
      mouth: 'Tongue high and forward, lips spread as in a smile.',
      english: 'The ee in “see”.',
      differs: 'Shorter and steadier: English ee often glides. Before another vowel it’s a quick y: ㄧㄚ is “ya”.',
      confuse: [['ㄩ', 'same tongue, with rounded lips']],
      notes: [
        'Pinyin writes y or yi when nothing comes before it: 一 yī is ㄧ, 也 yě is ㄧㄝˇ.',
        'The i in pinyin zhi, chi, shi, ri, zi, ci, si is not ㄧ: Zhuyin writes no vowel there.',
      ],
      example: { word: '一', pinyin: 'yi1' },
    },
    {
      sym: 'ㄨ', pinyin: 'u, w, wu', ipa: 'u', place: 'Vowel or glide', aspiration: null,
      hint: 'like the oo in “food”',
      mouth: 'Round the lips tightly and push them forward; pull the tongue back and up.',
      english: 'The oo in “food”.',
      differs: 'Lips more rounded, and no glide at the end. Before another vowel it’s a quick w: ㄨㄛ is “wo”.',
      confuse: [['ㄩ', 'tongue forward instead of back']],
      notes: [
        'Pinyin writes w or wu when nothing comes before it: 五 wǔ is ㄨˇ, 我 wǒ is ㄨㄛˇ.',
        'Pinyin hides it in -ui (ㄨㄟ, 水 shuǐ is “shway”) and -un (ㄨㄣ, “wun”).',
        'Pinyin u after j, q, x and y is ㄩ, not ㄨ.',
      ],
      example: { word: '五', pinyin: 'wu3' },
    },
    {
      sym: 'ㄩ', pinyin: 'ü, u, yu', ipa: 'y', place: 'Vowel or glide', aspiration: null,
      hint: 'say “ee” with the lips rounded',
      mouth: 'Say ㄧ (“ee”), then, keeping the tongue where it is, round the lips as for ㄨ.',
      english: 'No English equivalent. It’s the German ü or French u.',
      differs: 'Don’t say “you” (y + oo): the tongue stays forward the whole time and only the lips move.',
      confuse: [['ㄨ', 'tongue back instead of forward'], ['ㄧ', 'same tongue, lips spread']],
      notes: [
        'Pinyin only writes the dots after n and l (女 nǚ, but 努 nǔ is ㄨ). After j, q, x and y a plain u is ㄩ: 去 qù is ㄑㄩˋ, 雨 yǔ is ㄩˇ.',
        'In ㄩㄝ (pinyin -ue, yue) and ㄩㄢ (-uan, yuan) the lips start rounded.',
      ],
      example: { word: '雨', pinyin: 'yu3' },
    },

    // --- Finals -------------------------------------------------------------
    {
      sym: 'ㄚ', pinyin: 'a', ipa: 'a', place: 'Vowel', aspiration: null,
      hint: 'like the a in “father”',
      mouth: 'Open the mouth wide, tongue low and relaxed.',
      english: 'The a in “father”.',
      differs: 'Opener and a little further forward than in most English accents.',
      confuse: [],
      notes: ['The particle 啊 often changes with the sound before it, and is then written 呀 ya, 哇 wa or 哪 na.'],
      example: { word: '八', pinyin: 'ba1' },
    },
    {
      sym: 'ㄛ', pinyin: 'o', ipa: 'o', place: 'Vowel', aspiration: null,
      hint: 'like the “wo” in “wore”, without the r',
      mouth: 'Round the lips, tongue mid-height and back.',
      english: 'The vowel in “wore” or British “law”, without an r.',
      differs: 'A steady rounded vowel, not the “oh” glide of “go” (that’s ㄡ).',
      confuse: [['ㄡ', 'glides from o to u, like “go”'], ['ㄜ', 'same tongue, lips unrounded']],
      notes: [
        'On its own only in interjections like 喔 ō.',
        'After ㄅ ㄆ ㄇ ㄈ (pinyin bo, po, mo, fo) a short w glide comes first, so bo sounds like “bwo”. After other consonants Zhuyin writes that glide: ㄨㄛ (pinyin -uo).',
        'The o of pinyin -ong and -iong is not ㄛ: those are ㄨㄥ and ㄩㄥ.',
      ],
      example: { word: '我', pinyin: 'wo3' },
    },
    {
      sym: 'ㄜ', pinyin: 'e', ipa: 'ɤ', place: 'Vowel', aspiration: null,
      hint: 'like the u in “duh”, further back',
      mouth: 'Start from ㄛ, then unround the lips, keeping the tongue back and mid-height.',
      english: 'Close to the u in “duh”, said further back in the throat.',
      differs: 'Not the e in “bed” (that’s ㄝ). Many speakers let it glide slightly, starting higher: “ɯ-uh”.',
      confuse: [['ㄛ', 'same tongue, lips rounded'], ['ㄝ', 'tongue forward, like the e in “bet”']],
      notes: [
        'In the neutral tone (的 ˙ㄉㄜ, 了 ˙ㄌㄜ) it weakens to a short, relaxed “uh”.',
        'Pinyin e is ㄜ only on its own or straight after a consonant. In -ie and -üe it’s ㄝ, and in -ei, -en, -eng it’s part of ㄟ, ㄣ, ㄥ.',
      ],
      example: { word: '喝', pinyin: 'he1' },
    },
    {
      sym: 'ㄝ', pinyin: 'ê, e', ipa: 'ɛ', place: 'Vowel', aspiration: null,
      hint: 'like the e in “bet”',
      mouth: 'Tongue mid-height and forward, lips spread.',
      english: 'The e in “bet”.',
      differs: 'A pure vowel, slightly more open than English e.',
      confuse: [['ㄜ', 'tongue back, like the u in “duh”'], ['ㄟ', 'glides towards “ee”, like “day”']],
      notes: [
        'Almost never alone (only in the interjection 欸 ê). It comes after ㄧ and ㄩ: 也 yě is ㄧㄝˇ, 月 yuè is ㄩㄝˋ.',
        'Pinyin writes it e, without the circumflex, in -ie and -üe.',
      ],
      example: { word: '也', pinyin: 'ye3' },
    },
    {
      sym: 'ㄞ', pinyin: 'ai', ipa: 'ai̯', place: 'Diphthong', aspiration: null,
      hint: 'like “eye”',
      mouth: 'Start with an open ㄚ and glide up towards ㄧ.',
      english: 'The word “eye”, or the i in “kite”.',
      differs: 'Practically the same as English.',
      confuse: [['ㄟ', 'starts from e, like “day”']],
      notes: [],
      example: { word: '白', pinyin: 'bai2' },
    },
    {
      sym: 'ㄟ', pinyin: 'ei', ipa: 'ei̯', place: 'Diphthong', aspiration: null,
      hint: 'like the ay in “day”',
      mouth: 'Start from e and glide up towards ㄧ.',
      english: 'The ay in “day”.',
      differs: 'Practically the same as English.',
      confuse: [['ㄞ', 'starts from an open a, like “eye”']],
      notes: ['Pinyin -ui is ㄨㄟ: 水 shuǐ sounds like “shway”, not “shwee”. The e is shortest in tones 1 and 2.'],
      example: { word: '美', pinyin: 'mei3' },
    },
    {
      sym: 'ㄠ', pinyin: 'ao', ipa: 'au̯', place: 'Diphthong', aspiration: null,
      hint: 'like the ow in “cow”',
      mouth: 'Start with an open ㄚ and glide towards ㄨ, rounding the lips.',
      english: 'The ow in “cow”.',
      differs: 'Pinyin spells it ao, but it isn’t “a-oh”: it ends close to “oo”.',
      confuse: [['ㄡ', 'starts from o, like “go”']],
      notes: ['ㄧㄠ (pinyin -iao, yao) is “yow”.'],
      example: { word: '包', pinyin: 'bao1' },
    },
    {
      sym: 'ㄡ', pinyin: 'ou', ipa: 'ou̯', place: 'Diphthong', aspiration: null,
      hint: 'like the o in “go”',
      mouth: 'Start from a rounded o and glide towards ㄨ.',
      english: 'The o in “go” or “oh”.',
      differs: 'Practically the same as American English; the British “go” starts too far forward.',
      confuse: [['ㄠ', 'starts from an open a, like “cow”'], ['ㄛ', 'a steady o with no glide']],
      notes: ['Pinyin -iu is ㄧㄡ: 六 liù is ㄌㄧㄡˋ, “lyoh”. Pinyin hides the o, and it’s shortest in tones 1 and 2.'],
      example: { word: '口', pinyin: 'kou3' },
    },
    {
      sym: 'ㄢ', pinyin: 'an', ipa: 'an', place: 'Nasal final', aspiration: null,
      hint: 'like “ahn”',
      mouth: 'An open ㄚ, then the tongue tip goes up to the ridge behind the upper teeth for n.',
      english: 'Like “ahn”, the a of “father” plus n.',
      differs: 'English “an” in “can” is too far forward. Finish with a clear tongue-tip n: don’t let it slide into ng.',
      confuse: [['ㄤ', 'ends in ng, with the back of the tongue']],
      notes: [
        'After ㄧ the vowel rises: ㄧㄢ (pinyin -ian, yan) sounds like “yen”, not “yan”.',
        'After ㄩ (pinyin -üan, -uan after j q x, yuan) most speakers also raise it towards “yü-en”.',
      ],
      example: { word: '山', pinyin: 'shan1' },
    },
    {
      sym: 'ㄣ', pinyin: 'en', ipa: 'ən', place: 'Nasal final', aspiration: null,
      hint: 'like the en in “taken”',
      mouth: 'A short, relaxed “uh”, then the tongue tip goes up to the ridge behind the upper teeth for n.',
      english: 'The en in “taken”, or the un in “fun”.',
      differs: 'The vowel is a neutral “uh”, not the e in “ten”.',
      confuse: [['ㄥ', 'ends in ng, with the back of the tongue']],
      notes: [
        'ㄧㄣ (pinyin -in, yin) is “een”, ㄨㄣ (pinyin -un, wen) is “wun”, and ㄩㄣ (pinyin -ün, -un after j q x, yun) is “ü-n”.',
        'Many speakers in Taiwan and southern China don’t separate ㄣ from ㄥ, or ㄧㄣ from ㄧㄥ.',
      ],
      example: { word: '人', pinyin: 'ren2' },
    },
    {
      sym: 'ㄤ', pinyin: 'ang', ipa: 'aŋ', place: 'Nasal final', aspiration: null,
      hint: 'like “ahng”',
      mouth: 'An open ㄚ, pulled slightly back, then the back of the tongue rises to the soft palate for ng.',
      english: 'The a of “father” plus the ng of “sing”.',
      differs: 'No g sound at the end: ng is a single nasal sound, as in “singer”, not “finger”.',
      confuse: [['ㄢ', 'ends in n, with the tongue tip']],
      notes: [],
      example: { word: '忙', pinyin: 'mang2' },
    },
    {
      sym: 'ㄥ', pinyin: 'eng', ipa: 'əŋ', place: 'Nasal final', aspiration: null,
      hint: 'like the ung in “sung”',
      mouth: 'A short, relaxed “uh”, then the back of the tongue rises to the soft palate for ng.',
      english: 'The ung in “sung”.',
      differs: 'No g sound at the end, as with ㄤ.',
      confuse: [['ㄣ', 'ends in n, with the tongue tip']],
      notes: [
        'ㄧㄥ (pinyin -ing, ying) is “eeng”, often with a light “uh” before the ng.',
        'ㄨㄥ is spelled -ong in pinyin: 中 zhōng sounds like “joong”, with the oo of “book”. ㄩㄥ is spelled -iong (用 yòng is ㄩㄥˋ).',
        'With nothing before it, ㄨㄥ (pinyin weng) keeps the “uh”: “wuhng”.',
      ],
      example: { word: '冷', pinyin: 'leng3' },
    },
    {
      sym: 'ㄦ', pinyin: 'er, r', ipa: 'ɚ', place: 'Curled-back vowel', aspiration: null,
      hint: 'like the er in American “her”',
      mouth: 'Say ㄜ while curling the tongue tip up and back.',
      english: 'The er in American English “her”.',
      differs: 'It’s a whole syllable with no consonant before it (二 èr, 耳 ěr, 儿 ér). Many speakers open it to “ar” in the fourth tone.',
      confuse: [['ㄖ', 'a consonant that starts syllables']],
      notes: [
        'As a suffix (erhua, 儿化), common in northern speech, it r-colours the syllable before it: 哪儿 nǎr. Zhuyin writes ㄦ after that syllable. A final -n or -i drops out before it: 玩儿 wánr sounds like “wahr”.',
      ],
      example: { word: '二', pinyin: 'er4' },
    },
  ];

  const BY_SYMBOL = new Map(SOUNDS.map((s) => [s.sym, s]));

  // Zhuyin for one CEDICT syllable, or ''. Erhua syllables such as "nar3" have no Zhuyin
  // of their own, so they're read as the syllable without the r, plus ㄦ.
  function zhuyinOf(raw) {
    const { base, tone } = ZhPinyin.parseSyllable(raw);
    if (!tone) return ''; // letters and punctuation in entries such as "A A zhi4"
    const z = ZhPinyin.zhuyinSyllable(base, tone);
    if (z) return z;
    const m = /^(.+[^e])r$/i.exec(base);
    const stem = m && ZhPinyin.zhuyinSyllable(m[1], tone);
    return stem ? `${stem}ㄦ` : '';
  }

  // The sounds of `pinyins` (CEDICT pinyin strings, such as "ni3 hao3"), each listed
  // once, in the order they first appear. Tone marks and non-standard symbols (ㄫ) are
  // left out.
  function soundsOf(pinyins) {
    const seen = new Set();
    for (const pinyin of pinyins) {
      for (const raw of pinyin.split(/\s+/).filter(Boolean)) {
        for (const ch of zhuyinOf(raw)) {
          if (BY_SYMBOL.has(ch)) seen.add(ch);
        }
      }
    }
    return [...seen].map((ch) => BY_SYMBOL.get(ch));
  }

  globalThis.ZhBopomofo = { SOUNDS, soundsOf };
})();
