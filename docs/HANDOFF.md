# VolunteerHub: ab tak ka kaam

Date: 24 December 2026. Ye document naye Claude (ya kisi designer/developer) ke liye hai, taaki wo yahin se kaam aage badha sake.

**Agla kaam: owner apne computer pe naya code chala ke dekhe. Uske baad deploy, backup aur restore ka test, asli emails, bot check (Turnstile).** School (Phase 8) launch ke baad. Baaki sab local mein ban chuka hai.

## Claude Desktop mein pehla message

Ise copy karo aur apni images saath mein lagao:

> Ye document padho. VolunteerHub ka design dobara banana hai: professional, business-level, public website. Main reference images de raha hu, look unke hisaab se rakhna. Colours: cool steel grey, midnight charcoal, aur vibrant coral orange sirf chhote highlight ke liye. Pehle sirf home page ka design desktop aur mobile dono mein dikhao. Mere haan bolne ke baad baaki pages banana. Mujhse simple Hinglish mein baat karna.

Saath mein ye dena:

1. Ye file.
2. Apni images. Har ek ke saath likho: "aisa look chahiye" ya "ye photo website pe lagani hai".
3. `docs/screenshots` ki images, taaki pata chale abhi kaisa dikhta hai.
4. Code bhi badalwana hai toh project folder `C:\DEV\GithubRepo\VolunteerHub` ka access. `.env` file kabhi mat dena, usme passwords hain.

## Website kya hai

NGO apne volunteering events post karte hain, log unhe dhoondh ke join karte hain. NGO attendance verify karta hai aur volunteer ko verified hours, badge aur certificate milte hain.

- Pehle India, baad mein worldwide.
- Website sabke liye hai. **Public pages pe school, students ya pilot ka zikr nahi.**
- Admin har NGO ke documents check karta hai, tabhi wo event post kar sakta hai.
- Website ka text abhi English mein hai.

## Kya ban chuka hai

Kul 11 phases hain (0 se 10). Donation alag hai aur abhi sirf plan mein hai.

| Phase | Haalat |
|---|---|
| 0. Setup | Computer pe Docker mein chal raha hai. GitHub ke automatic tests aur AWS abhi try nahi hue |
| 1. Accounts | Bana hai: sign-up, email confirm, login, password reset, naam aur password badalna, admin ka two-factor. Baaki: Google login |
| 2. NGO verification | Bana hai: NGO form, document upload, admin review, emails |
| 3. Events | Bana hai: create, edit, cancel, admin check, public event list, event page, NGO page |
| 4. Volunteers | Bana hai: pasand, sujhav, join (turant ya NGO ke haan se), waiting list, emails, reminders, NGO ke apne 3 sawaal, skills |
| 5. Attendance + rewards | Bana hai: attendance list, verified hours, badges, certificates, certificate check, feedback, admin hours wapas le sakta hai. Baaki: teacher ka confirm (Phase 8 ke saath) |
| 6. Gallery | Bana hai: logo, cover, event ki picture, event ke baad ki photos (private, aur 5 tak public). Baaki: photo ka automatic check, teacher ki manzoori (Phase 8) |
| 7. Safety + privacy | Bana hai: reports, admin queue, account suspend, site ke hisse pause karna, admin log, data ki copy, account delete, purana data apne aap saaf. Bina login ke report bhi hoti hai. Baaki: bot check (Turnstile), shikayat sunne wale insaan ka naam |
| 8. School feature | Baaki |
| 9. Pilot | Baaki |
| 10. Public launch | Baaki |

### Photos, sawaal, skills, naam aur password (24 December)

- Sab `db/migrations/0015_photos_and_questions.sql` mein hai.
- **Event ki photos:** NGO `/ngo/events/[id]/photos` pe 50 tak photos dalta hai, event shuru hone se 60 din baad tak. Sirf NGO, admin aur jo aaye the wahi dekhte hain. 5 tak public ho sakti hain, admin ke haan ke baad. Private photos 180 din baad delete.
- **Photo hatwana:** koi bhi, bina account ke, "Ask to remove" daba sakta hai. Photo turant hat jaati hai, phir admin dekhta hai. Admin wapas laye toh ajnabi use dobara nahi chhupa sakta; jo aaya tha wo, ya child safety ki report, chhupa sakti hai. Chhupi photo ke rehte NGO account delete nahi kar sakta.
- **3 sawaal:** NGO join form mein pooch sakta hai. Aadhaar, PAN, caste, religion, income, password poochna mana hai (`forbidden` list `lib/event.ts` mein; koi list poori nahi hoti). Jawab event ke 7 din baad delete.
- **Naam:** 30 din mein 3 baar badal sakte hain. Certificate pe wahi naam rehta hai jo milte waqt tha.
- **Password:** badalne pe baaki sab devices logout, aur email jata hai.
- **Round 4 simulation:** ek breaker aur ek user agent. Breaker ki 8 aur user agent ki 18 baatein; jo zaroori thi theek hui, aur breaker ne fixes do baar dobara check kiye. Uski aakhri kami (0015 mein 20 reports wali had) test se check hui hai.
- **Jaan boojh ke chhoda:** join ke baad jawab badalna, city/state ko optional karna, NGO ke event page ke buttons ka naya order, photo wapas aane pe dobara email.

### Photos: logo, cover aur event picture (23 December)

- Sab `db/migrations/0014_pictures.sql` mein hai. NGO `/ngo/pictures` pe logo aur cover dalta hai, aur event ke page pe event ki picture.
- `lib/make-picture.ts` har photo ko `sharp` se naye sire se banata hai (max 1600 x 1200). Isse GPS location aur chhupi cheezein hat jaati hain. Sirf JPG, PNG, WebP. Ek baar mein ek hi photo banti hai, memory bachane ke liye.
- Naye NGO ki photo admin check tak chhupi rehti hai. Draft ya submitted event ki photo event ke saath approve hoti hai. Admin kisi bhi photo ko kaaran likh ke hata sakta hai, tab file delete ho jaati hai.
- Photo na ho toh cause ka drawing dikhta hai, aur logo na ho toh naam ke pehle akshar (`components/picture.tsx`).
- Naya page `/ngos`: saare checked NGOs. Home pe 3 ya zyada NGO hon tabhi unka section aata hai.
- WhatsApp preview mein event ki photo aati hai.
- Photos database mein hain, total 4 GB tak. Virus check nahi hai, par file naye sire se banti hai.

### Simulation: 3 rounds (23 December)

Agents ne ek alag copy pe site todi (breakers) aur alag-alag log banke use ki (student, maa, recruiter, NGO coordinator). Phir research, plan, fix, aur dobara test. Badlav `0012_simulation_fixes.sql` aur `0013_second_round.sql` mein hain.

- **Attendance:** internet jaye ya do phone ek saath likhein, kuch gum nahi hota. Ek banda do NGO ki list mein ho toh baaki logon ke hours nahi rukte. Chalta event jaldi khatam ho sakta hai, aur sabko email jata hai.
- **Naya NGO:** badlav admin ke check tak alag rukta hai, purana event online rehta hai. NGO tab tak "naya" hai jab tak uske 3 approved events sach mein ho na jayein aur kisi ki attendance na lage. Pehle 3 event approve karake cancel karna kaafi tha.
- **Volunteer:** login ke baad usi event pe wapas, state ya purane naam (Panjim, Bangalore) se search, calendar file, WhatsApp share, event chhodne ka email.
- **Bharosa:** feedback se naam nahi pata chalta, certificate pe QR aur NGO ke links, NGO page pe past events, galat phone number mana.
- Event ab 20 ghante se lamba nahi ho sakta, taaki attendance ka time ek hi din ka matlab de.
- **Jaan boojh ke chhoda:** NGO ke helper logins, Excel download, sab volunteers ko message, haan bolne ke baad wapas lena, photos. Account delete hone pe NGO shayad pehchan le ki kaunsa feedback uska tha (6 se zyada jawab chahiye).
- Round 3 ke fixes tests se check hue hain, par unpe chautha breaker round nahi hua.

### Phase 7 kaise chalta hai

- Sab `db/migrations/0011_safety.sql` mein hai. Report admin ko turant email hoti hai; child safety, harassment aur unsafe sabse upar aate hain. NGO ya volunteer ko kabhi nahi bataya jata ki report hui ya kisne ki.
- Account delete: volunteer ka sab kuch turant jata hai. Jis NGO ke events mein log aaye the, uska account khaali khol ban jata hai, taaki doosron ke hours aur certificates bache rahein.
- Suspend hua NGO account delete karke usi registration number se wapas nahi aa sakta.
- Admin ka account website se delete nahi hota; pehle `scripts/admin.mjs remove` chalana hai.
- `/admin` pe sabse neeche switches hain: naye accounts, join, publish, upload pause karne ke liye.
- `lib/mail.ts` har ghante purane logins, 30 din purane adhure sign-up aur purani NGO files saaf karta hai.

### Phase 5 kaise chalta hai

- Sab `db/migrations/0010_attendance.sql` mein hai. NGO list mein time likhta hai, phir submit karta hai. Submit pe hi hours milte hain; dobara submit karne pe sirf badlav judta hai.
- List event se 1 ghanta pehle khulti hai, khatam hone ke 72 ghante baad band. NGO bhool jaye toh reminder jata hai, aur volunteer kabhi apne aap absent nahi hota.
- Hours event ke time ke andar hi ginte hain, 15 minute tak round down, 30 minute se kam pe kuch nahi, ek din mein max 6 ghante.
- `reward_ledger` mein entry kabhi badalti nahi, sirf nayi judti hai. Certificate valid hai ya nahi, ye har baar ledger se nikalta hai.
- 50 hours wale certificate pe NGO ke sign ki khaali jagah hai. Website khud sign nahi karti.
- Doosre badge ka naam "Deep Roots" rakha hai (`lib/hours.ts`), badal sakte ho.
- Security review Claude ne khud kiya hai, kisi alag reviewer ne nahi.

### Phase 4 kaise chalta hai

- Join, leave, NGO ka faisla aur waiting list database functions mein hain (`db/migrations/0008_volunteers.sql`). Wo event ko lock karte hain, isliye capacity se zyada log confirm nahi ho sakte.
- Emails pehle `auth.mail` table mein lagte hain. `lib/mail.ts` har 3 second mein unhe bhejta hai; `instrumentation.ts` use server ke saath chalu karta hai. Reminder 48 aur 3 ghante pehle jata hai.
- Volunteer ka phone aur emergency contact NGO ko sirf confirm hone pe dikhta hai, event ke 7 din baad tak.
- Phase 4 ka security review 23 December ko hua (Claude ne khud kiya, kisi alag reviewer ne nahi). Jo mila wo `0009_volunteer_fixes.sql` mein theek hai: log jud chuke ho toh event online se in-person nahi ban sakta, naya banda line nahi tod sakta, bade events tez hain, jagah badalne ka email 10 minute ruk ke ek hi jata hai, aur support wali baat event ke 7 din baad delete hoti hai.
- Last time to join ke baad waiting list se koi apne aap confirm nahi hota.

## Pages jo bane hain

| Kiske liye | Page | Address |
|---|---|---|
| Sab | Home | `/` |
| Sab | Events ki list, filters ke saath | `/events` |
| Sab | Ek event | `/events/[id]` |
| Sab | NGOs ki list, ek NGO ka page | `/ngos`, `/ngos/[id]` |
| NGO | Logo aur cover, ek event ki photos | `/ngo/pictures`, `/ngo/events/[id]/photos` |
| Sab | Sign up, login | `/sign-up`, `/login` |
| Sab | Email confirm, password reset | `/confirm-email`, `/forgot-password`, `/reset-password` |
| Sab | Terms, Privacy (draft, vakil ko dikhane hain) | `/terms`, `/privacy` |
| Login ke baad | Mera account | `/account` |
| Login ke baad | Mere events, pasand aur contacts | `/my-events`, `/account/volunteer` |
| Login ke baad | Hours, badges aur certificates | `/my-hours` |
| Sab | Report karna, apni reports | `/report` |
| Login ke baad | Account delete, data ki copy | `/account/delete`, `/api/my-data` |
| Admin | Reports aur log | `/admin/reports`, `/admin/log` |
| Sab | Certificate check | `/certificates`, `/certificates/[code]` |
| NGO | Ek event ke volunteers aur attendance | `/ngo/events/[id]/volunteers`, `/ngo/events/[id]/attendance` |
| NGO | Registration aur status | `/ngo`, `/ngo/details`, `/ngo/contact`, `/ngo/documents` |
| NGO | Apne events | `/ngo/events`, `/ngo/events/new`, `/ngo/events/[id]`, `/ngo/events/[id]/edit` |
| Admin | Dashboard aur review | `/admin`, `/admin/ngos/[id]`, `/admin/events/[id]` |

### Home page pe abhi kya hai

1. Heading "Give your time to an NGO you can trust.", do links (Create your account, Browse events), aur badhte paudhe ki drawing: 5, 15, 30, 50 hours ke rewards.
2. How volunteering works: 4 steps aur ek sample attendance sheet.
3. What we check before an NGO can post: 4 checks.
4. Know what you are joining: safety ki 4 baatein, dark background pe.

## Design

### Owner kya chahta hai

- Professional, business-level look. "Kaam chalau" nahi.
- Colours: **cool steel grey, midnight charcoal, aur vibrant coral orange**. Coral "cherry on top" hai, yaani thoda sa.
- Pehle teal aur marigold colours the. Unpe wapas nahi jaana.

### Abhi kya kami hai

- Photos ab NGO upload kar sakte hain, par home page ke upar abhi bhi drawing hai, asli photo nahi.
- Andar ke pages (login, account, NGO, admin) ka naya look 24 December ko bana: `components/page-head.tsx` aur `components/form-page.tsx`. Account page owner ke kehne pe usi din poora dobara bana: naam bada, 50 pankhudi ka phool (har verified hour ki ek, `components/hour-flower.tsx`), agla event, aur settings ek list mein (`app/account/settings.tsx`). Wahi look `/my-events` aur `/my-hours` pe bhi hai. Event banane ka form phone pe abhi bhi lamba hai.

### Abhi ke colours

| Kaam | Colour |
|---|---|
| Page background | `#F4F6F8` |
| Cards | `#FFFFFF` |
| Halka steel grey | `#E9EDF1`, `#E0E6EC` |
| Patli lines | `#CFD6DD` |
| Input ki border | `#6B7885` |
| Text | `#1A2028` |
| Halka text | `#4D5965` |
| Button, midnight charcoal | `#252E39`, hover `#3A4654`, dabane pe `#12171D` |
| Coral orange | `#FF6B45` |
| Success | `#2B6B2F` on `#EAF4E8` |
| Warning | `#855000` on `#FFF3D9` |
| Error | `#B3261E` on `#FCECEA` |

Coral pe safed text ya safed pe coral ka chhota text mat lagana: contrast kam hai, padhne mein dikkat hogi. Coral ke upar charcoal text theek hai (4.87).

### Kya badal sakte hain

Layout, sections, images, font, corners, shadows, home page ka text, logo, paudhe ki drawing: sab. `docs/PLAN.md` ke design rules (section 12) purane design ke hain; owner ki images unse upar hain.

### Kya nahi badalna

- Nakli numbers, nakli reviews ya nakli partner logos nahi.
- Jo feature bana nahi hai, use aise mat dikhana jaise wo chal raha ho.
- Photo wahi jiska use karne ka haq ho. AI se bane logon ko asli volunteer bata ke mat dikhana.
- Har input ka naam dikhna chahiye. Status mein icon aur shabd dono, sirf colour nahi.
- Buttons mobile pe kam se kam 44px. 360px chaudi screen pe page side mein scroll na ho.
- Text ka contrast kam se kam 4.5.
- Forms ke fields, unke `name` aur unke actions waise hi rahein, warna save hona band ho jayega.

### Images lagane ke liye

| Jagah | Size (shuruaat ke liye) |
|---|---|
| Home ki badi photo | 1920 x 1080 |
| Home ke sections | 1200 x 800 |
| Event card | 800 x 500 |

Images `public` folder mein rakho aur Next.js ka `Image` component use karo. Doosri website ki image ka link nahi chalega, security rule use rokta hai.

## Developer ke liye

- Next.js 16.5.3, React 19, TypeScript 6, Tailwind CSS 4, PostgreSQL 18, Better Auth, Docker. Next.js 16.5.2 se neeche kabhi nahi.
- Chalane ka aur tests ka tareeka `README.md` mein hai. Site: `http://localhost:3000`. Test emails: `http://localhost:8025`.

| Kya badalna hai | File |
|---|---|
| Saare colours | `app/globals.css` |
| Home page | `app/page.tsx` |
| Header, footer, logo | `components/site-header.tsx`, `components/site-footer.tsx`, `components/logo.tsx` |
| Font | `app/layout.tsx` |
| Forms ka look | `components/form.tsx`, `components/form-page.tsx` |
| Event ki list aur details | `components/event-rows.tsx`, `components/event-details.tsx` |
| Browser icon, email ke colours | `app/icon.svg`, `lib/email.ts` |

**Design karte waqt inhe mat chhedna:** `db`, `proxy.ts`, `app/api`, `lib` (email ke colours chhod ke), aur `actions` wali files. Inme security hai.

- `proxy.ts` ke security rule ki wajah se JSX mein `style={...}` kaam nahi karega. Tailwind classes use karo. Bahar ke scripts, fonts aur images bhi band hain.
- Database ki purani migration files kabhi edit nahi karni. Naya badlav `0016_...sql` mein jayega.
- Look badalne pe kuch browser tests ka text ya jagah badalni padegi, jaise paudhe wala test. Security ke tests mat hatana.

### Security mein kya laga hai

- Database khud har user ka data alag rakhta hai (Row Level Security).
- 10 galat password pe login 15 minute band. Ek address se bahut zyada login requests bhi rukti hain.
- Admin area two-factor ke bina nahi khulta. Koi website se khud ko admin nahi bana sakta.
- NGO ke documents private hain. Naye NGO ke events admin check karta hai, jab tak 3 sach mein ho na jayein.
- Phase 3 ke review mein 7 kamiyan mili thi. 6 theek ki gayi; saatvi (kai accounts milke upload rok sakte hain) kam hui hai, khatam nahi.

### Hosting ka plan

AWS Mumbai mein ek chhota server, private subnet mein, Docker ke saath, Cloudflare ke peeche. Andaaza lagbhag $13 mahina. $65 wala plan owner ne mana kiya hai. **Abhi kuch deploy nahi hua.**

## Abhi adhura kya hai

1. **Tests:** 178 database/unit tests aur 148 browser tests ek alag copy pe pass hue (24 December). Aakhri chhote fixes ke baad unse jude browser tests dobara chale. Owner ke Docker pe abhi nahi chale.
2. **Git:** sab kuch `main` pe hai.
3. **Test data:** database mein tests ke nakli accounts aur NGOs hain (`@example.test` email, "Beach Trust ..." naam). Launch se pehle hatane hain. Ek account aur hai jo test ka nahi hai, use mat hatana.
4. **Login ke extra kaam:** Google login, bot check (Turnstile). Dono ke liye bahar ke account chahiye.
5. **Files:** NGO documents abhi database mein hain, total 5 GB tak. Virus check nahi hai.
6. **Backup:** backup aur restore abhi try nahi hua.

Poora plan, NGO verification ke rules, rewards, gallery, school aur donation: `docs/PLAN.md`.

## Screenshots

`docs/screenshots` mein:

- `home`, `events`, `signup`: naye colours, desktop aur mobile.
- `andar-ke-pages-1` aur `andar-ke-pages-2`: NGO, admin aur event pages. Ye **purane teal colours** mein hain; layout wahi hai, colours ab badal chuke hain. Inme dikh raha data nakli hai.
