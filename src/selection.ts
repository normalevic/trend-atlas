import { aiTopic, type Observation, type Video } from './model.ts'

// European niche content collects fewer likes than US-wide hits.
export const minWeeklyViews = 20_000
export const minLikes = 1_000
export const minObservedGrowth = 5_000
export const aiMinLikes = 2_500
export const aiMinObservedGrowth = 5_000
// Luxembourg has a small audience: rank whatever is found, without reach floors.
export const localTopic = 'Luxembourg'
export const likeFloor = (topic?: string) => topic === localTopic ? 0 : topic === aiTopic ? aiMinLikes : minLikes
export const viewFloor = (topic?: string) => topic === localTopic ? 0 : minWeeklyViews
export const growthFloor = (topic?: string) => topic === localTopic ? 1 : minObservedGrowth

export function rentalListing(title: string) {
  const t = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  const offer = /\b(?:new rental listing|available for rent|apartment for rent|townhomes? for rent|book your stay|schedule (?:a|your) (?:tour|viewing))\b|#(?:apartmentforrent|houseforrent|forrent)\b/.test(t)
  const details = /\b(?:loyer|rent|surface|studio|appartement|bedrooms?|bathrooms?|colocation|sq ft|caution)\b|\d\s*(?:€|m2|\/month)/.test(t)
  const availability = /\b(?:a\s?louer|for rent|disponible immediatement|disponible des maintenant|contactez.nous|contacter sur whatsapp|base rent|check availability)\b/.test(t)
  const personal = /\b(?:i (?:found|rented|pay)|my (?:rent|apartment)|how to|conseils?|comment trouver|je (?:paie|paye|loue)|mon loyer)\b/.test(t)
  return (offer || (availability && details)) && !personal
}

function commercialPost(video: Video) {
  const t = video.title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  if (/#(?:ad|sponsored|publicite|tiktokgoblackfriday|[a-z0-9]+partner)\b|\b(?:paid partnership|collaboration commerciale|lien affilie|affiliate link|promo code|code promo|travel deals? just released)\b/.test(t)) return true
  const lodging = /\b(?:hotels?|resorts?|airbnb|rooms?|suites?|chambres?|sejour|nuits?|lodges?|villa)\b/.test(t)
  const offer = /\b(?:book (?:now|direct|today|your)|reserve[rz]? (?:maintenant|votre)|check availability|deals? in (?:my|our) bio|bons plans dans (?:ma|notre) bio|par personne|per night|personalized quote|link in (?:my |our )?bio|lien (?:en|dans (?:ma|notre)) bio)\b/.test(t)
  const handle = video.url.match(/\/@([^/]+)\//)?.[1]?.toLowerCase() ?? ''
  const lodgingAccount = /(?:^|[_.])(?:hotels?|resorts?|auberge)(?:[_.]|$)/.test(handle)
  const travelDeal = /#(?:voyagepascher|traveldeals|hoteldeals|sejourpascher)\b/.test(t)
  const salesHook = /\b(?:alerte bon plan|litteralement gratuit a ce stade|deal alert|flash sale)\b/.test(t)
  const rentalPitch = /\bwhy (?:book|rent|stay)\b[^?!]{0,100}\bwhen you can (?:book|rent|stay)\b[^?!]{0,90}\b(?:mansion|villa|vacation home|suites?|resort)\b/.test(t)
  return rentalPitch || (lodging && offer) || (lodgingAccount && (lodging || offer)) || (travelDeal && salesHook)
}

// Exclude unrelated uses such as "strip", "travel size" or "time travel".
const travelTerms = /\b(?:road\s?trips?|day\s?trips?|trips?|travel(?:ing|ling|er|ler|s|led|ed)?|vacations?|itinerar\w*|destinations?|touris\w*|voyag\w*|vacances|escapades?|airport\w*|layovers?|boarding pass|overnight train|train journey|national parks?|backpacking|hiking trail|island hopping|flight attendant|scenic drive|cruise (?:ship|vlog))\b|#(?:\w*travel\w*|\w*trip|airport\w*|nationalpark\w*|cruisetok|hikingadventures)\b/
function travelCaption(title: string) {
  const text = title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  return travelTerms.test(text.replace(/#?(?:\btime[ _]?travel\w*|\btravel[- ]?sized?|\btrip(?:ped|ping)? over|\b(?:guilt|power|bad) ?trip)\b/g, ''))
}

// A scene plus a country flag can convey a visit without any travel keywords.
const visitScene = /(?:\b(?:first (?:morning|night|sunrise)|day (?:one|\d+)|\d+ (?:days|hours)) (?:in|on))\s+\p{L}/iu
const countryFlag = /\p{Regional_Indicator}{2}/u

const topicSignals: Record<string, RegExp> = {
  'City Life': /citylife|city life|urban|urbain|en ville|centre.?ville|quartier|neighborhood|commut|subway|metro|public transport|transport en commun|congestion.?pricing|new york city|brussels|bruxelles|amsterdam|zurich|berlin|paris|munich|vienna|copenhagen|day in my life|apartment tour|biking|cycling/,
  'Expats & Immigration': /expat|abroad|overseas|immigr|etranger|vivre en|arrivee en|dating in|life in|moving to|moved to|international.?student|usatoeurope|working.?holiday|immigr|\bvisa\b|workvisa|citizenship|(?:american|us|u\.s\.)\s*citizen|green.?card|oath.?ceremony|nationalite|naturalis|naturaliz|titre.?de.?sejour|residence permit|prefecture|regroupement familial|blue.?card|bureaucra|anmeldung|learning (?:the |a )?(?:language|german|dutch|french)|moving to (?:europe|germany|the netherlands|belgium|switzerland|luxembourg)/,
  'Culture Shock': /culture.?shock|choc.?culturel|cultural difference|(?:shocked|surprised) me (?:in|about|when)|differences? culturell|reverse culture|habitudes? (?:en|aux|francais)|dating in/,
  'Luxembourg': /luxemb|letzebuerg|#lux(?:life|city)?\b|kirchberg|esch.sur.alzette|differdange|frontalier/,
  'Comedy': /comedy|skit|sketch|humou?r|dr[oô]le|blague|funny|satire|parod|comedie|microtrottoir|\bpov\b|stereotyp|relatable/,
  'Travel': /week.?end (?:getaway|away|in|a)\b/,
  'Sights': /hidden.?gem|landmark|museum|musee|museo|touris|visite|visiting|village|patrimoine|monument|insolite|architecture|balade|annecy|national.?park|state.?park|castle|chateau|viewpoint|scenic.?overlook|cathedral|fortress|waterfall|canyon|dolomit(?:es|i|en)|yosemite|yellowstone|angels.?landing|machu.?picchu|mont.?saint.?michel/,
  'Life in Europe': /life.?in.?europe|vie.?en.?europe|expat|vivre en|arrivee en|dating in|etudiants? etrangers?|villes d.europe|titre.?de.?sejour|living in|life in|\brent(?:s|al)?\b|loyer|cost.?of.?living|what.?i.?spend|budget|grocer|courses|salar|salaire|expenses|depenses|cout de la vie|prix|\bearn|income|\btax(?:es)?\b|paycheck|how much/,
}

function captionForReview(video: Video) {
  return video.hashtags?.length ? [video.title, ...video.hashtags.map(tag => '#' + tag)].join(' ') : video.title
}
// News, politics and fundraising are not adaptable content, whatever the topic (8 Dec 2026:
// "immigrant in Europe" returned police operations, Channel crossings and ICE fundraisers).
export function newsPost(caption: string) {
  const text = caption.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  return /(?:^|[^-\w])breaking(?: news|:)|#breakingnews|#news\b|\bnews (?:report|update)\b|\billegal (?:im)?migrants?\b|\bmigrants?\b|\bdeport|#ice\b|\bice (?:raids?|agents?|detention)\b|\bborder (?:patrol|crossings?)\b|\basylum\b|\brefugees?\b|channel crossings?|\belections?\b|right.wing|left.wing|#hardright|\bpolice (?:launch|said|say|arrest|operation|raid)|\bjournalists?\b|\breporters?\b|\bprime minister\b|\bpresident\b|\bpolitic(?:s|al|ians?)\b|gofund|go fund me|#bringmydadhome/.test(text)
}
function excludedVideo(video: Video, caption: string, topic?: string) {
  return video.isAd || commercialPost({...video, title:caption}) || rentalListing(caption) || newsPost(caption)
    || (topic && topic !== 'Comedy' && /roblox|minecraft|#gameplay/i.test(caption))
}
function matchesTopic(caption: string, topic?: string) {
  if (!topic || !topicSignals[topic]) return true
  const text = caption.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  if (topic === 'Life in Europe') {
    if (/\b(?:apply (?:now|already)|submit your application)\b/.test(text) && /\bmove abroad\b/.test(text)) return false
    const place = /europ|german|deutsch|france|french|paris\b|parisian|parisien|berlin|luxemb|amsterdam|lisbon|london|spain|italy|italia|sweden|vienna|brussels|netherlands|switzerland|norway|finland|denmark/.test(text)
    const dailyLife = /living|life|everyday|daily|routine|expat|abroad|moving|moved|usatoeurope|americanin|arbeiten|ausbildung|alltag|quotidien|vivre|vie en|dating in|stoßluften|stossluften|\brent|grocer|salar|price|cost|\btax|spend|earn/.test(text)
    return place && dailyLife
  }
  if (topic === 'Expats & Immigration') {
    const newsOrSimulation = /(?:\bact|bill) could pass|bill would (?:change|allow)|elected officials are calling on|#politics\b|ai[- ]simulated/.test(text)
    const solicitation = /\bcall (?:our|my) (?:law )?office|book (?:a|your) consultation|review your immigration history|gofund\.me|no donation is too small|(?:click )?link in my bio/.test(text)
    if (newsOrSimulation || solicitation) return false
  }
  if (topic === 'City Life') {
    if (/arrested and charged|police (?:said|are searching)|breaking news/.test(text)) return false
    if (/#nyc(?:apartment|life|living)\b|#livinginnyc\b/.test(text) && !/#gtamemes/.test(text)) return true
    if (/#nyc\b|#newyorkcity\b/.test(text) && /benches|livingalone|commut|subway|apartment|neighbou?rhood/.test(text)) return true
  }
  if (topic === 'Sights') {
    // A landmark can be the backdrop for a listing, outfit, meal or interview.
    const incidental = /\blisted by\b|#(?:luxuryhomes|\w*realtor|outfitinspo)\b|\b(?:full day of eating|my (?:thanksgiving|christmas) dinner)\b/
    const privateBuild = /\b(?:building|renovating|restoring) (?:a|our|my) (?:home|house)\b/.test(text) && /\b(?:my|our) family\b/.test(text)
    const politicalInterview = /\b(?:politique|politics)\b/.test(text) && /\b(?:interview|rencontre)\b/.test(text)
    if (incidental.test(text) || privateBuild || politicalInterview) return false
  }
  return (topic === 'Travel' && (travelCaption(caption) || (countryFlag.test(caption) && visitScene.test(caption)))) || topicSignals[topic].test(text)
}
export function aiEvidence(video: Video) {
  const text = captionForReview(video).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  if (/\b(?:tutorial|tutoriel|how to (?:create|make|generate)|best ai (?:tools|generators)|comment (?:creer|generer)|try our (?:ai|generator))\b/.test(text)) return ''
  if (video.aiGenerated) return 'AI label in the source data'
  if (/\b(?:i|we) (?:bought|ordered) ai[- ]generated .{0,70}in real life\b/.test(text)) return ''
  if (/(?:#(?:aivideos?|aigenerated(?:video)?|aifilm|aicartoons?|aistor(?:y|ies)|aiinterview|videoia|aigc)\b|\bai[- ](?:generated|simulated|created|video|film)\b|#(?:sora(?:ai|2)?|veo ?3|googleveo|veo3video|kling(?:ai)?|seedance(?:ai)?|hailuo(?:ai)?|aianimation|aiart(?:video)?|midjourney ?video|runwayml)\b|\b(?:generated|made|created|animated) (?:with|by|using|in) (?:ai|sora|veo ?3?|kling|runway|seedance|hailuo)\b|\bgener(?:e|ee|es|ees) (?:par|avec) (?:une? |l['’]?)?(?:ia|intelligence artificielle)\b)/.test(text)) return 'AI mentioned in the caption or hashtags'
  return ''
}
export function relevantVideo(video: Video, topic?: string) {
  const caption = captionForReview(video)
  if (topic === aiTopic) return !excludedVideo(video, caption) && Boolean(aiEvidence(video))
  return !excludedVideo(video, caption, topic) && matchesTopic(caption, topic)
}

export function organicVideo(video: Video) {
  const caption = captionForReview(video)
  return !video.isAd && !commercialPost({ ...video, title: caption }) && !rentalListing(caption)
}

// Each weekly archive already covers the publication window. A relevant clip
// can be discovered under another topic in the same market.
export function weeklyTravelCandidates<V extends Video>(sections: {market: string; topic: string; weekly?: V[]}[], travel: {market: string; weekly?: V[]}) {
  if (!travel.weekly) return travel.weekly
  const videos = new Map(travel.weekly.map(v => [v.id, v]))
  for (const section of sections) {
    if (section.market !== travel.market || section.topic === 'Travel') continue
    for (const video of section.weekly ?? []) {
      if (!videos.has(video.id) && relevantVideo(video, 'Travel')) videos.set(video.id, video)
    }
  }
  return [...videos.values()].sort((a,b) => (b.views ?? -1) - (a.views ?? -1))
}

export function selectVideos<T extends { market?: string, topic?: string, weekly?: Video[], ranked: Observation[], rest: Observation[] }>(section: T, checkTopic = true) {
  const relevant = (v: Video) => relevantVideo(v, checkTopic ? section.topic : undefined)
  const topic = checkTopic ? section.topic : undefined
  const eligible = (v: Video) => (v.likes ?? 0) >= likeFloor(topic) && relevant(v)
  const popular = (v: Video) => (v.views ?? 0) >= viewFloor(topic) && eligible(v)
  const observations = [...section.ranked, ...section.rest]
  const candidates = section.weekly ?? observations
  const review = checkTopic && section.market === 'US' && section.topic === 'Travel'
    ? candidates.filter(v => {
        if ((v.views ?? 0) < minWeeklyViews || (v.likes ?? 0) < minLikes) return false
        const caption = captionForReview(v)
        return !excludedVideo(v, caption, 'Travel') && !matchesTopic(caption, 'Travel')
      }).sort((a,b) => b.views! - a.views!)
    : []
  const sampleIds = [...new Set(candidates.map(v => v.id))]
  const unverified = candidates.filter(v => v.likes == null && (v.views ?? 0) >= minWeeklyViews && relevant(v))

  const ranked = []
  for (const v of observations) {
    if (!eligible(v) || v.prior == null || v.views == null || !v.minutes || v.minutes <= 0) continue
    const growth = v.views - v.prior
    if (growth < growthFloor(topic)) continue
    ranked.push({ ...v, reason: '', growth, perHour: growth * 60 / v.minutes })
  }
  ranked.sort((a,b) => b.perHour - a.perHour || b.growth - a.growth || a.id.localeCompare(b.id))
  const ids = new Set(ranked.map(v => v.id))
  return { ...section, sampleIds, unverified, review, weekly: section.weekly?.filter(popular),
    rest: [...section.rest,...section.ranked].filter(v => !ids.has(v.id) && popular(v)).map(v => ({...v,growth:null})), ranked }
}
