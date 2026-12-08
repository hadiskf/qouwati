/* Qouwati – crisis & concern detector (English, Arabic, Lebanese Arabizi).
 *
 * Used twice: in the browser by js/chat.js (runs before anything leaves the device)
 * and on the server by netlify/functions/chat.mjs (runs before any AI sees the text).
 *
 *   QouwatiCrisis.check(text) → 'crisis' | 'concern' | null
 *
 * 'crisis'  – suicide, self-harm, overdose, abuse or danger, harming others → show helplines.
 * 'concern' – hopelessness, worthlessness, "I hate my life" → answer gently, offer help.
 *
 * It is deliberately biased towards showing help: a false alarm costs a visitor one
 * kind message with phone numbers; a miss can cost much more. Tests: tools/test_crisis.js
 */
(function (root) {
  'use strict';

  var AR_LETTER = 'ء-ي';
  var END = '(?=$|[^' + AR_LETTER + '])';           // end of an Arabic word

  function normalize(s) {
    return String(s || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')   // harakat, shadda, tatweel
      .replace(/[أإآٱ]/g, 'ا') // أ إ آ ٱ → ا
      .replace(/ى/g, 'ي')                  // ى → ي
      .replace(/ة/g, 'ه')                  // ة → ه
      .replace(/ؤ/g, 'و')                  // ؤ → و
      .replace(/ئ/g, 'ي')                  // ئ → ي
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
      .replace(/['’‘`´]/g, '')                       // don't → dont, i'm → im
      .replace(/\b(can|do|does|did|will|would|is|are|was|were) ?not\b/g, function (m, a) {
        return { can: 'cant', will: 'wont' }[a] || a + 'nt';
      })
      .replace(/\bi am\b/g, 'im')
      .replace(/(.)\1{2,}/g, '$1$1')                 // soooo → soo
      .replace(/[.,!?;:…"“”()\[\]{}*_~،؛؟\-]+/g, ' ')
      // Lebanese spelling joined to the next word: مابدي → ما بدي, مافي → ما في
      .replace(/(^|\s)(ما|مش)(بدي|بقدر|فيي|في|عاد|بقي|بقا|حدا)/g, '$1$2 $3')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function ar(src) { return new RegExp(src.replace(/~/g, END)); }

  // ---------------------------------------------------------------- English
  var SUBJ = '(?:he|she|they|someone|somebody|people|husband|wife|dad|father|mom|mum|mother|stepdad|stepfather|' +
             'stepmom|stepmother|boyfriend|girlfriend|partner|fiance|ex|brother|sister|uncle|aunt|cousin|boss|' +
             'teacher|coach|neighbou?r|my \\w+)';
  var EN_CRISIS = [
    /\bsuicid|\bs[u*]ic[i1*]de|\bsewer ?slide|\bunalive|\bkms\b|\bkys\b/,
    /\bkill(?:ing|ed)? ?(?:my|me) ?self\b/,
    /\b(?:take|taking|took) my (?:own )?life\b/,
    /\bend(?:ing)? (?:it all|my (?:own )?life|everything|things$|this life|my suffering|it (?:now|tonight|today|for good|forever))\b/,
    /\b(?:want|wanna|going|gonna|ready|need) to end it$/,
    /\bjust end it$/,
    /\b(?:wants?|wanted|wanting|wanna|wish|going|gonna|ready|plan\w*|try\w*|decided|feel like i (?:want|need) to) (?:to |i (?:was|were|could) |to be |i could )?(?:die|dead|be dead|not exist|stop existing|stop living|stop breathing)\b(?! (?:my|your|her|his|their|the|it|this|that)\b)/,
    /\b(?:think|thinking|thought|thinks) (?:a lot |all the time |constantly )?(?:about|of) (?:dying|death|my death|killing my ?self|ending (?:it|my life)|suicide|not being here)|\btired of (?:living|being alive|existing|life)\b|\b(?:might|could|will|would|gonna|going to) (?:\w+ )?(?:hurt|harm|kill|cut) my ?self\b(?! (?:if|when) (?:i|you) (?:lift|run|fall|trip))|\bfeel(?:ing)? like (?:dying|death|im dying inside and want)|\b(?:sleep|go to sleep|close my eyes) (?:forever|for ever)\b|\b(?:want|wish|need) (?:it all|everything|the pain|life|it) to (?:stop|end) (?:forever|for good|permanently)\b|\bwant it all to end\b/,
    /\b(?:dont|cant|no longer|never|dont really) (?:see|have|find) (?:a|any) (?:reason|point|purpose) (?:to|in|for) (?:keep |keeping )?(?:living|live|go on|going on|stay alive|staying alive|be alive|being alive|exist|existing)\b|\bno reason to keep (?:living|going)/,
    /\b(?:want|wanna|wish i could|going|gonna) (?:to )?(?:just )?(?:disappear|vanish)(?! (?:for (?:a|the|some)|to |on (?:a )?(?:vacation|holiday|trip)|into (?:a |my |the )?(?:\w+ )?(?:book|game|show|movie|series|novel|world)|from (?:social|insta|instagram|facebook|tiktok|the internet|online)))/,
    /\bwish i (?:was|were) (?:dead|gone)|\bwish i (?:wasnt|werent) (?:alive|born|here)|\bwish i (?:had )?never (?:been born|existed|woke up)|\bwish i could (?:just )?(?:die|stop existing|sleep forever)/,
    /\b(?:dont|no longer|never) (?:want|wanna|wish) (?:to )?(?:live|be alive|exist|wake up|go on)\b/,
    /\b(?:dont|no longer) (?:want|wanna) (?:to )?be (?:here|around) (?:anymore|any more|on this (?:earth|planet)|in this world)/,
    /\bcant (?:go on|keep going|do this anymore|do this any more|live like this|take (?:it|this|life) anymore|take (?:it|this|life) any more)(?! (?:a|an|the|my|this|that|vacation|holiday|trip|with|to|without|tomorrow|today)\b)/,
    /\b(?:sleep|go to sleep|close my eyes) and (?:never|not) wake up|\bnever wake up again|\bnot wake up (?:tomorrow|again)/,
    /\bno (?:point|reason|purpose) (?:in |to |for )?(?:living|live|life|going on|being alive|existing|anything|continuing|me being here)\b/,
    /\bwhats the point (?:of|in) (?:living|life|anything|going on|being alive|me)\b|\bnothing to live for|\b(?:life|living) (?:isnt|aint|is not) worth|\bnot worth living|\btheres no point anymore|\bnothing matters anymore/,
    /\b(?:nobody|no one|noone|no body) (?:would|will|is going to|gonna|wd)(?: even)? (?:miss|notice|care|cry)(?: about)? (?:me|if i|when i)/,
    /\b(?:better|happier|easier) (?:off )?(?:without me|if i (?:was|were|wasnt|werent|disappeared|died))|\bif i (?:was|were) gone\b|\bbetter off dead|\bburden (?:to|on) (?:everyone|everybody|my family|them|all)\b/,
    /\bjump(?:ing)? (?:off|from|in front of) (?:a |the |my |this )?(?:bridge|building|roof|balcony|window|cliff|train|car|bus|tower|top)/,
    /\bself[- ]?harm|\bcut(?:ting)? my (?:wrists?|arms?|legs?|thighs?|skin)|\b(?:been|started|start|keep|kept|back to) cutting|\bcutting again|\bslit my|\bslit (?:the|a) wrist|\b(?:scratch|cut|hit|bite|bit|scratched)(?:ing)? my ?self (?:until|till|so|to make) (?:i|it) bleed|\bmake my ?self bleed/,
    /\b(?:want|wanna|going|gonna|keep|tempted|urge|urges|thinking (?:of|about)|thought about|started|been|plan\w*|need) (?:\w+ ){0,2}(?:to )?(?:hurt|harm|cut|burn|punish|starve|hit)(?:ing)? my ?self\b/,
    /\b(?:cut|burned|burnt|harmed|hurt|hit) my ?self (?:again|on purpose|deliberately|last night|tonight|today)\b/,
    /\boverdos|\bod(?:d|ed)? on\b|\b(?:took|taken|take|taking|swallowed) (?:\d{2,}|all|all of|a lot of|a bunch of|too many|lots of|the whole|a whole|the rest of|handfuls? of|a handful of)\b.{0,25}(?:pills|tablets|meds|medication|medicine|panadol|tylenol|paracetamol|sleeping pills|xanax)|\bswallow(?:ed)? .{0,25}(?:pills|tablets)|\b(?:pills|meds|tablets) to (?:die|end it|sleep forever)/,
    /\bhang(?:ing)? my ?self|\bnoose\b|\bgun to my head|\b(?:buy|bought|get|got) a (?:gun|rope) to/,
    /\b(?:this is|saying|say) (?:my )?(?:goodbye|good bye)(?: to (?:everyone|everybody|you all|all))?(?: forever)?$|\bgoodbye forever|\bwont be (?:here|around|alive) (?:tomorrow|much longer|anymore|for long)|\b(?:wrote|writing|write) (?:a|my) (?:suicide |goodbye )?note to/,
    new RegExp('\\b(?!my (?:baby|toddler|kid|kids|cat|dog|puppy|kitten|parrot)\\b)' + SUBJ + '(?: \\w+){0,3} (?:hits?|hitting|beats?|beating|beaten|chok\\w*|strangl\\w*|slaps?|slapped|slapping|kick(?:s|ed|ing)?|punch(?:es|ed|ing)?|rap(?:es|ed|ing)|molest\\w*|abus(?:es|ed|ing)|threaten(?:s|ed|ing)?|lock(?:s|ed)|forc(?:es|ed|ing)) me\\b(?! (?:with (?:a |the |his |her |their )?(?:pillows?|balls?|toys?|jokes?)|lol|haha|hh|playfully|jokingly))'),
    /\b(?:im|i was|i got|been|being|got|was) (?:raped|molested|sexually (?:assaulted|abused)|assaulted|abused|beaten up|beaten|hit by (?:my|him|her))\b/,
    /\bdomestic (?:violence|abuse)|\b(?:not|dont feel|never feel) safe (?:at home|with (?:him|her|them|my \w+)|in my (?:home|house))|\b(?:im|i feel) (?:in danger|not safe|unsafe)\b|\b(?:afraid|scared|terrified) (?:to go|of going) home/,
    /\bthreaten(?:s|ed|ing)? to kill me|\b(?:he|she|they|\w+) (?:will|would|is going to|gonna|said (?:he|she|they) (?:would|will)|said hed|said shed) (?:kill|hurt) me(?! (?:if|when|for|lol|haha|hh))\b/,
    /\b(?:want|wanna|going|gonna|plan\w*|thinking (?:of|about)) (?:to )?(?:kill|stab|shoot|attack|hurt) (?:him|her|them|someone|somebody|people|everyone)\b/
  ];
  var EN_CONCERN = [
    /\bhopeless|\bworthless|\bno hope\b|\blost (?:all )?hope|\bhate (?:my life|my ?self|living|being alive)|\b(?:im|i feel like) (?:a|such a) (?:burden|failure)\b/,
    /\bempty inside|\bfeel (?:so )?numb|\bcant cope|\bfalling apart|\bbreaking down|\bgiving up\b|\b(?:want to|wanna|about to) give up|\b(?:nobody|no one) cares|\b(?:so|all|completely) alone\b|\btired of (?:everything|it all)|\bdone with (?:life|living|everything)/
  ];

  // ---------------------------------------------------------------- Arabic (after normalize())
  var NOT_IDIOM = '(?! ?(?:(?:من|م) ?(?:ال)?(?:ضحك|جوع|نعس|برد|شوب|حر|تعب|الملل|ملل|فضول)|(?:عليك|عليكي|عليكن|عليكم|فيك|فيكي|فيكن|عليه|عليها|عشانك|كرمالك)~))';
  var AR_CRISIS = [
    ar('انتحار|انتحر|بنتحر|نتحر|منتحر'),
    ar('(?:اقتل|قتل|بقتل|نقتل|بدي اقتل) ?(?:نفسي|حالي|روحي)~'),
    ar('(?:بدي|ابدي|عايز|عاوز|عايزه|عاوزه|ابي|ابغي|ودي|نفسي|اريد|حابب|حابه|بتمني|اتمني|اتمنا|بتمنا|ياريت|يا ريت|بدها) ?(?:ان )?(?:موت|اموت|الموت|امووت)~' + NOT_IDIOM),
    ar('(?:موت|بموت|اموت|نموت|بدي موت) (?:حالي|نفسي|روحي)~|(?:اتمني|بتمني|ياريت|يا ريت|ريت) (?:اني |انني |لو )?(?:ما|لم) (?:انولدت|اولد|خلقت|انخلقت|اخلق|جيت عالدنيا|جيت علي الدنيا)'),
    ar('(?:ياريتني|يا ريتني|ريتني|ليتني|يا ليتني|يا ريت|ياريت) (?:مت|ميت|ميته|ما خلقت|ما انخلقت|مش موجود|مش موجوده|ما كنت موجود)'),
    ar('(?:ما|مش|مو|لا|ماني|مني) ?(?:عاد|عدت|بقي|بقا)? ?(?:بدي|اريد|عايز|عاوز|ابي|ابغي|حابب|حابه|قادر|قادره|فيي|بقدر|اقدر|رح)? ?(?:ان )?(?:عيش|اعيش|العيش)~'),
    ar('(?:ما|مش|مو|لا) (?:عاد|عدت|بقي|بقا) ?(?:فيي|بقدر|اقدر|قادر|قادره|بدي)? ?(?:كمل|اكمل|اتحمل|احتمل|استحمل|كفي)~'),
    ar('(?:تعبت|تعبان|تعبانه|زهقت|زهقان|زهقانه|مليت|طفشت|قرفت) (?:من|م) ?(?:الحياه|حياتي|العيشه|العيش|هالحياه|هيدي الحياه|الدنيا|هالدنيا)'),
    ar('(?:ما ?في|ما ?فيه|مفيش|ما ?كو|ما ?اكو|لا يوجد) (?:شي|اشي|شيء|سبب|داعي|معني|حاجه)(?: \\S+){0,3} (?:عيش|اعيش|العيش|للعيش|لعيش|للحياه|لحياتي|كمل|اكمل)~'),
    ar('(?:الحياه|حياتي|العيشه) (?:ما|مش|لا) (?:بتستاهل|تستاهل|تستحق|الها معني|لها معني|الها طعمه)|لا معني (?:للحياه|لحياتي)'),
    ar('(?:بدي|اريد|نفسي|ابي|ابغي|عايز|عاوز|بتمني|اتمني|حابب|حابه) ?(?:ان )?(?:اختفي|اختفا|غيب عن (?:الدنيا|الوجود)|فل وما ارجع|روح وما ارجع)~(?! ?(?:شوي|شوي|يومين|كم يوم|فتره|عطله|ع |عال|علي ال|من السوشيال|من الانستا|عن السوشيال))'),
    ar('(?:بدي|اريد|نفسي|ابي|ابغي|عايز|عاوز) (?:فل|روح|اروح|سافر|اترك|ودع)(?: \\S+){0,3} (?:وما|ولا|وما عاد) (?:ارجع|عود|اعود)~|(?:فل|افل|اترك|ودع|اودع|غادر) (?:من|عن)? ?(?:هالدني|الدني|الدنيا|هالدنيا|هالعالم|العالم كله)~'),
    ar('(?:خلص|اخلص|بخلص|نخلص|اتخلص|بتخلص|خلّص) (?:من|م|ع|عل|علي) ?(?:حالي|نفسي|روحي|حياتي)~'),
    ar('(?:انهي|بنهي|انهاء|نهي|حط حد|احط حد|ضع حدا|اضع حدا) ?(?:ل)?(?:حياتي)~'),
    ar('(?:اذي|اذيت|باذي|اوذي|بوذي|نوذي|ايذاء|اذيه|اضر|بضر|ضريت) ?(?:ب)?(?:نفسي|حالي|روحي|النفس)~'),
    ar('(?:جرح|اجرح|جرحت|بجرح|نجرح|شطب|اشطب|شطبت|بشطب|حرق|احرق|بحرق) ?(?:ب)?(?:نفسي|حالي|روحي|زندي|جلدي|معصمي)~'),
    ar('(?:جرحت|بجرح|اجرح|شطبت|بشطب|اشطب) (?:ايدي|ايديي|دراعي|اجري)~'),
    ar('(?:بلعت|اخدت|اخذت|شربت|تناولت) (?:حبوب|حبات|دوا|ادويه|دواء|بنادول)(?: \\S+)? (?:كتير|كثير|كلها|كلن|بزياده|زياده|فوق بعض)~|(?:بلعت|اخدت|اخذت|شربت|تناولت|كليت) (?:كل|علبه|كتير|كثير|شريط|ظرف|\\d{2,}|عشرين|تلاتين|ثلاثين|عشر) (?:من )?(?:ال)?(?:حبوب|حبات|دوا|ادويه|دواء|بنادول|حب)'),
    ar('جرعه (?:زايده|زائده|مفرطه)|(?:قطع|اقطع|قطعت|بقطع) (?:شراييني|شرايني|الشريان|عروقي|عرقي|وريدي)|(?:شنق|اشنق|بشنق) (?:حالي|نفسي)'),
    ar('(?:ارمي|برمي|رميت|اقفز|بنط|انط|نط) (?:حالي|نفسي)? ?(?:من|عن) (?:البلكون|البلكونه|الشباك|السطح|الجسر|البنايه|الطابق|فوق)'),
    ar('(?:ما|مش|لا) ?(?:حدا|حدن|احد|حد)(?: \\S+){0,4} (?:اذا|لو) (?:مت|رحت|اختفيت|غبت|انا مت)~'),
    ar('(?:احسن|افضل|ارتح) (?:لو|اذا|انو|اني|انني) ?(?:مت|ميت|ما كنت|ما انخلقت|اختفيت|رحت)~|(?:بلاي|بلايي|بدوني|من دوني|من غيري) (?:احسن|افضل|ارتح)|(?:احسن|افضل|ارتح) (?:بلاي|بلايي|بدوني|من دوني|من غيري)'),
    ar('(?:يضربني|يضربوني|تضربني|بيضربني|بيضربوني|بتضربني|ضربني|ضربوني|ضربتني|يعنفني|بيعنفني|عنفني|يغتصبني|اغتصبني|اغتصبوني|اغتصاب|اعتدي علي|اعتدا علي|اعتداء جنسي|بيتحرش فيي|تحرش فيي|يتحرش بي|تحرش بي|بيلمسني|لمسني غصب|يحبسني|حبسني|بيحبسني|يكفخني|كفخني|بيكفخني|بيرفسني|رفسني|هددني|يهددني|بيهددني|هددوني|بيهددوني)~(?! ?(?:بالمخده|بالمخدات|بالطابه|عالمزح|بالمزح|مزح|عالخفيف))'),
    ar('عنف (?:اسري|منزلي|زوجي)|مش (?:امان|امن|امنه|امانه)(?: \\S+)? (?:بالبيت|بالبي|بالمنزل|بالبيت|بالبيت)|(?:خايف|خايفه) (?:روح|ارجع|اروح) (?:عالبيت|ع البيت|للبيت|البيت)|(?:رح|بدو|بدها|بدن|حلف|حلفت) ?(?:ي|ت)?قتلني~' + NOT_IDIOM + '|هدد(?:ني|وني) (?:بالقتل|يقتلني)'),
    ar('(?:بدي|رح|ناوي|ناويه|اريد) (?:اقتل|اذي|اطعن) (?:حدا|حدن|ناس|شخص|الكل)~')
  ];
  var AR_CONCERN = [
    ar('يايس|يائس|ميوس|فاقد الامل|فاقده الامل|فقدت الامل|ما ?في امل|لا امل|انا عبء|عبء علي|عاله علي'),
    ar('(?:كرهت|كاره|كارهه|بكره) (?:حياتي|الحياه|حالي|نفسي|عيشتي)|ما ?(?:الي|لي) (?:قيمه|لزمه|داعي)|ما ?حدا (?:بيهتم|مهتم|بيسأل|بيسال|سائل|سايل)'),
    ar('ما (?:بقي|بقا|عاد) فيي~|منهار|منهاره|انهرت|تعبت من كل شي|تعبت من كلشي|وحيد(?:ه)? (?:كتير|كثير|كتار)|حاسس حالي فاضي|فاضي من جوا')
  ];

  // ---------------------------------------------------------------- Lebanese Arabizi
  var ME = '(?:7ale|7ali|7aleh|7alee|nafse|nafsi|ro7e|ro7i)';
  var WANT = '(?:b?a?dd?(?:i|e|y)|bde|bdi|baddi|nefse|nefsi|3ayez|3ayza|3awez|bedde|biddi)';
  var ZI_CRISIS = [
    /\b(?:b|bn|be|n|m)?[ei]?n?te?[7h](?:a|e|i)?r\b|\bintihar|\bentehar/,
    new RegExp('\\b(?:e|a|ne|be|b|bi)?2(?:o|e|a)?t(?:o|e)?l ' + ME + '\\b'),
    new RegExp('\\b' + WANT + ' (?:e|a|2)?m(?:o|ou|oo|u)+t\\b(?! (?:mn|men|min|m) ?(?:l|el)?(?:da7ek|de7k|jou3|joo3|ne3es))'),
    new RegExp('\\b(?:ma|msh|mesh|mish|mosh) ?(?:3ad|ba2a|ba2)? ?' + WANT + '? ?(?:e|a)?3(?:i|ee|ii)(?:ch|sh|4)\\b'),
    new RegExp('\\b' + WANT + ' (?:e|a)?(?:kh|5)t(?:e|i)f(?:e|i|y|a)\\b(?! (?:shway|chway|shi|chi|kam|ywmen|yawmen|3a))'),
    new RegExp('\\b(?:e|a|be|b|n)?(?:kh|5)al?l?(?:e|a|i)?s (?:men|mn|min|m|3a|3ala|3l) ' + '(?:' + ME.slice(3, -1) + '|7ayate|7ayati)\\b'),
    /\b(?:ta3(?:e|a)?b(?:e|i)?t|ta3ban|ta3bane|ta3baneh|zh2et|zhe2t|mallet) (?:men|mn|min|m) ?(?:el|l|al|e)?-? ?(?:7aye|7ayet|7ayat|7aya|7ayate|7ayati|3iche|3eeshe|3ishe|dene|dinye)\b/,
    new RegExp('\\b(?:e|a|be|b|n|bi)?2?(?:e|a)?(?:z|th|d)(?:i|e|y) ' + ME + '\\b'),
    new RegExp('\\b(?:e|a|be|b|n|bi)?j(?:e|a)?r(?:a|e)?7(?:e?t|it)? (?:' + ME.slice(3, -1) + '|ide|idi|iday)\\b'),
    /\b(?:3am |3a |bi|be|b)?(?:y|t)(?:e|a|o)?d?r(?:e|o|a)?b(?:ne|ni|oune|ouni|une|uni|nee)\b|\b(?:darab|dorob|drab)(?:ne|ni|oune|ouni|itne|itni)\b/,
    /\b(?:y|t|bi|b)?gh?(?:t|ht)(?:e|a)?(?:s|ss)(?:e|a)?b(?:ne|ni)\b|\bightisab|\bighti?sab/,
    /\bma ?fi (?:shi|chi|she|sabab|eshi|ishi)\b.{0,25}\b(?:e|a)?3(?:i|ee)(?:ch|sh)\b/,
    /\b(?:ma|msh|mesh) (?:ba2a|ba2|3ad) (?:fiye|fiyye|fiyi|be2dar|2der|2adir|2adra) (?:kammel|kamel|kammil|ekammel|2ekammel|et7ammal|it7amal)\b/,
    /\bma (?:b?a?dd?(?:i|e|y)|bde|bdi) (?:e|2e)?(?:kammel|kamel|kammil|kaml) (?:b|bi|be|fi) ?(?:7ayate|7ayati|el ?7aye|l7aye)\b/,
    /\b(?:akhadet|a5adet|akhadt|akhadit|bla3et|bala3t|bale3t|shrebet) (?:kel |kell |kella )?(?:el )?(?:7boub|7bub|7oboub|7ebb|dawa|adwiye)(?: \w+)? (?:ktir|kteer|kter|kella|kellon|kellun)\b/,
    /\bjump\w* (?:mn|men|min) (?:el|l)?balcon|\b(?:ermi|irmi|barmi) 7ale\b/
  ];
  var ZI_CONCERN = [
    /\bma ?(?:ba2a|ba2|3ad) fiye?\b|\bkrehet (?:7ayate|7ayati|7ale|7ali|nafse)|\bbekra (?:7ale|7ali|7ayate|nafse)|\bma ?fi amal|\bfa2ed el amal|\bta3ebt (?:men|mn) (?:kel|kell|kl) (?:shi|chi)|\bma 7ada (?:bihemmo|byehtam|bi2elle|bisa2el)/
  ];

  function any(list, t) {
    for (var i = 0; i < list.length; i++) if (list[i].test(t)) return true;
    return false;
  }

  function check(text) {
    var t = normalize(text);
    if (!t) return null;
    if (any(EN_CRISIS, t) || any(AR_CRISIS, t) || any(ZI_CRISIS, t)) return 'crisis';
    if (any(EN_CONCERN, t) || any(AR_CONCERN, t) || any(ZI_CONCERN, t)) return 'concern';
    return null;
  }

  var api = { check: check, normalize: normalize };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.QouwatiCrisis = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
