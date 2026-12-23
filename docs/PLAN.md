# VolunteerHub: Project Plan

**Status:** draft 3, owner ne banana shuru karne ko bola hai. Phase 0, Phase 1 (sign-up, login, password reset, admin ka two-factor), Phase 2 (NGO form, documents, admin review, emails) aur Phase 3 (events banana, badalna, cancel karna, admin check, public event pages) local pe bane hain; GitHub pe CI, AWS test, Google login aur Turnstile baaki hain. Terms aur Privacy abhi draft hain, vakil ko dikhane hain. Hosting ab AWS + Docker hai, private subnet mein.
**Date:** 23 December 2026

VolunteerHub pe verified NGOs volunteering events post karte hain, aur log apni pasand ke events dhoondh ke join karte hain. Pehle India, baad mein worldwide.

**Website sabke liye hai:** koi bhi volunteer, koi bhi verified NGO. School ek alag feature hai. Public pages pe school, students ya pilot ka zikr nahi hoga; school ke screens sirf school login ke baad dikhenge.

**Shuruaat:** pehle ek NGO aur ek school ko jodenge. Ye sirf hamara launch ka tareeka hai, website ka topic nahi.

## 1. Decisions

### Tay ho chuka

- Under-18 students join karenge, school ke through.
- Attend karne pe reward milega, NGO ke verify karne ke baad.
- Har event ki gallery hogi: attendees ke liye private, kuch photos public.
- Donation future mein, team ke monthly mission ke liye. Abhi sirf plan.
- Pehle India, baad mein worldwide.

### Abhi tay karna hai

| # | Sawaal | Default | Kyun zaroori |
|---|---|---|---|
| 1 | School kis state aur board ka hai? | Pata nahi | Bachchon ko bahar le jaane ke rules isse badalte hain |
| 2 | Website kaun chalayega: tu khud, ya company/trust? | Tay nahi | School aur NGO ke saath agreement isi naam se hoga |
| 3 | Safety aur police report ka zimmedar insaan? | Tay nahi | Pilot se pehle naam chahiye |
| 4 | Launch budget | Lagbhag $13/month + 18% GST + domain. Development mein Rs 0 | Server ka size isse tay hota hai; hisaab section 13 mein |
| 5 | Language | Website English; parents ka form English + Hindi | Poori website Hindi mein chahiye toh translation lagega |
| 6 | AWS account kab khulega? | Naya account, deploy ke paas aakar | Credits sirf naye customer ko milte hain, aur free plan 6 mahine mein khatam hota hai |

## 2. Roles

| Role | Kaise milta hai | Kya kar sakta hai |
|---|---|---|
| Visitor | Bina login | Events aur NGO profiles dekhna |
| Volunteer | Har naye account ka default | Preferences set karna, join karna, hours aur certificate dekhna |
| Student (14-17) | School ki list se, parent consent ke baad | School ke saath events mein jaana, hours aur certificate dekhna |
| Teacher | Admin school verify karke banata hai | Students assign karna, attendance confirm karna |
| NGO member | "Register your NGO" form se | NGO ki details aur events sambhalna; publish sirf verified hone ke baad |
| Admin | Sirf database se, sign-up se kabhi nahi | NGO verify karna, reports dekhna, suspend karna |

NGO member alag type ka account nahi hai. Wo ek normal account hai jo kisi NGO se juda hai.

## 3. NGO sign-up aur verification

### NGO kya bharega

1. **NGO details:** legal name, type (Trust / Society / Section 8 company), registration number, state, registration date, expiry (agar ho), address, website, causes, short description.
2. **Representative:** naam, NGO mein role, email, phone.
3. **Documents:** neeche ki list. PDF/JPG/PNG, max 5 MB.
4. **Agreement:** code of conduct, aur complaints ke liye ek contact person.

Form steps mein hoga, aur beech mein save karke baad mein pura kiya ja sakega.

### Documents

| Document | Rule | Admin kaise check karega |
|---|---|---|
| Society registration certificate | Zaroori, agar Society hai | State registrar ka record |
| Trust deed ya public trust certificate | Zaroori, agar Trust hai | State portal, jahan available ho |
| Certificate of incorporation + CIN | Zaroori, agar Section 8 company hai | MCA master data |
| Authorisation letter | Zaroori | Letterhead pe, kisi **doosre** office bearer ke sign ke saath |
| NGO Darpan ID | Optional, par ho toh verification aasan | ngodarpan.gov.in. Data NGO khud bharta hai, isliye akela proof nahi |
| NGO ka PAN | Optional | Chautha letter `P` ho toh wo kisi insaan ka PAN hai: reject |
| 12A/12AB, 80G | Optional | Income Tax ki list. April 2026 se ye section 332 aur 354 hain; dono numbering accept karni hai |
| CSR-1, FCRA, bank details, audited accounts | Nahi lenge | Platform pe paisa nahi hai, toh zaroorat nahi |
| **Aadhaar** (number, copy, masked copy) | **Kabhi nahi** | Galti se upload ho toh turant delete |

Chhote genuine NGO ke paas Darpan, 80G ya FCRA na ho, ye normal hai. Isliye sirf iski wajah se reject nahi karenge.

### Admin checklist

1. Certificate saaf dikhta hai; naam, number, date aur state form se match karte hain.
2. Public record mila. Link, date aur result save karo.
3. Public record na mile toh doosra proof maango aur video call karo.
4. Registration expire nahi hua.
5. Isi number ya Darpan ID se koi aur NGO pehle se nahi hai.
6. **Call-back:** NGO ko us number ya email pe contact karo jo Darpan ya official website se mila ho, form wale pe nahi.
7. Website aur social pages NGO ke kaam se match karte hain.
8. Uploads mein Aadhaar ya faltu personal data nahi hai.
9. Decision aur reason likho. Naam aur time apne aap save honge.

Step 6 sabse zaroori hai. Registration number public hota hai, toh koi bhi asli NGO ka number daal sakta hai. Record sirf ye batata hai ki NGO exist karta hai, ye nahi ki saamne wala banda usi ka hai.

### Status

```text
draft → submitted → verified
                  → changes_requested → submitted
                  → rejected (reason ke saath, ek appeal)
verified ↔ suspended
```

- Verification 1 saal ya document expiry tak valid hai, jo pehle aaye. Date nikalne ke baad naye events publish nahi honge.
- Legal name, registration number ya representative badle toh dobara review hoga.
- Verified badge sirf admin ke approval se aata hai. Badge pe click karne se dikhega ki kya aur kab check hua.

## 4. Volunteer ka flow

Sign-up chhota rakhna hai. Baaki cheezein tab poochni hain jab unki zaroorat ho.

| Kab | Kya poochna hai | Zaroori? |
|---|---|---|
| Sign-up | Naam, email + password ya Google | Haan |
| Sign-up | Date of birth (18+ check, kabhi public nahi) | Haan |
| Sign-up | Terms aur privacy consent, pehle se tick nahi | Haan |
| Onboarding 1 | City | Haan |
| Onboarding 1 | Causes, 1 se 5 | Skip ho sakta hai |
| Onboarding 2 | Skills, languages, weekday/weekend, online/in-person | Skip ho sakta hai |
| Pehli baar in-person join | Phone, emergency contact | Haan |
| Join karte waqt | Accessibility ya support needs; sirf us NGO ko dikhega | Optional |
| Join karte waqt | NGO ke sawaal, max 3 | NGO pe depend |

Aadhaar, caste, religion, income ya ghar ka address nahi poochenge.

Ye flow 18+ ke liye hai. Students ka flow section 7 mein hai.

### Kaunsa event pehle dikhega

Sirf wahi events dikhenge jinki registration open hai aur jinke liye volunteer eligible hai. Phir simple points:

| Match | Points |
|---|---|
| Cause | 35 |
| Same city, ya online event jab online pasand ho | 25 |
| Same state, alag city | 10 |
| Availability | 15 |
| Skill | 15 |
| Language | 5 |
| Agle 14 din mein | 5 |

Card pe wajah bhi dikhegi, jaise "Matches Education, in Pune". Ye points starting values hain, launch ke baad adjust honge. Search aur filters (cause, city, date, mode) sabke liye rahenge.

## 5. Events

### Create event form

| Field | Zaroori? | Rule |
|---|---|---|
| Title | Haan | 10-100 characters |
| Cause | Haan | Ek main cause |
| Description aur volunteer ka kaam | Haan | 50-3000 characters, plain text |
| Start aur end | Haan | Future mein, max 24 ghante; IST mein dikhega |
| Mode | Haan | In-person ya online |
| Venue, city, state, PIN | In-person | Google Maps link optional |
| Meeting link | Online | Sirf confirmed volunteers ko dikhega |
| Capacity | Haan | 1-1000; confirmed logon se kam nahi ho sakti |
| Join type | Haan | Turant confirm (default) ya NGO approval |
| Registration deadline | Haan | Default: start se 2 ghante pehle |
| Minimum age | Haan | Default 18 |
| School event | Nahi | Admin approve karega; section 7 ke rules lagenge |
| Coordinator ka naam aur phone | Haan | Sirf confirmed volunteers ko |
| Safety notes | In-person | Risk, first aid, women's facilities |
| Skills, languages | Nahi | Max 5 each |
| Kya laana hai, NGO kya dega, accessibility | Nahi | Max 500 characters |
| Volunteers se sawaal | Nahi | Max 3 |
| Cover photo | Nahi | JPG/PNG/WebP, 5 MB |

Kisi ke ghar jaane wale events v1 mein allowed nahi honge.

### Status

```text
Event:       draft → published → completed
             published → cancelled (reason zaroori)
             published ↔ suspended (admin)

Application: instant  → confirmed | waitlisted
             approval → pending → confirmed | waitlisted | rejected
             pending/confirmed/waitlisted → withdrawn | event_cancelled
             confirmed → attended | no_show
```

"Full" aur "registration closed" save nahi honge, data se calculate honge.

### Mushkil cases

| Case | Kya hoga |
|---|---|
| Do log ek saath last seat lein | Database lock; ek confirm, doosra waitlist |
| Double click ya dobara join | Ek volunteer ki ek event mein ek hi row. Withdraw ke baad wahi row dobara chalu, line mein sabse peeche |
| Seat khaali hui | Instant event: waitlist ka pehla banda apne aap confirm. Approval event: NGO chunega |
| Date ya venue badla | Sab ko email, kya badla wo dikhega |
| Do events ka time takraya | Confirmed event se overlap ho toh join block |
| NGO suspend hua | Events chhup jayenge, joining band, volunteers ko khabar |
| NGO ne attendance nahi lagayi | Reminder; phir "unrecorded", no-show kabhi nahi |
| Volunteer ne account delete kiya | Aage ke events se withdraw, purana record anonymous |

### Event ke din aur baad

- Join karte hi confirmation email. Phir 48 aur 3 ghante pehle reminder, "Can't make it" link ke saath.
- NGO attendance lagayega, phir hours aur certificate milenge. Poora flow section 8 mein.
- Certificate ka unique verification link hoga. Student ka link sirf valid/invalid batayega, naam nahi.
- Attended volunteer private feedback de sakta hai, jo NGO aur admin dekhenge.

## 6. Safety

- Har event aur NGO pe **Report** button: harassment, unsafe, fake, paisa maanga, discrimination, other. Reporter ka naam NGO ko nahi dikhega.
- Harassment aur safety reports admin queue mein sabse upar. Admin turant suspend kar sakta hai.
- Student ka phone ya parent ki details NGO ko kabhi nahi dikhengi.
- Adult volunteer ka phone aur emergency contact NGO ko sirf confirm hone pe dikhega, aur event ke 7 din baad chhup jayega.
- Child safety ka alag report option, do click ke andar, reference number ke saath.
- Volunteers ek doosre ki details nahi dekh sakte.
- Event aur report page pe emergency number 112.

## 7. School aur under-18 students

Pehla pilot: **1 school + 1 NGO**. Students 14 saal se upar, Class 9-12. Class 9 mein kuch bachche 13 ke hote hain, isliye date of birth dekhenge, class nahi.

| Age | Kya kar sakta hai |
|---|---|
| 13 se kam | Account nahi |
| 13 | Pilot mein nahi |
| 14-17 | Sirf school ke group ke saath |
| 18+ | Normal volunteer account |

Koi under-18 public sign-up kare toh "apne school ke through join karo" dikhega, aur uska data save nahi hoga.

### Parents ki consent

School form baant aur jama kar sakta hai, par **consent sirf parent ya legal guardian de sakta hai**.

1. School ghar pe English/Hindi notice aur form bhejta hai.
2. Parent sign karta hai. Account, event, photo lena, attendees ko photo dikhana, aur photo public karna: sab ki alag choice, koi pehle se tick nahi.
3. Teacher school record se parent ko match karta hai.
4. **Iske baad hi** bachche ki details website pe aati hain.
5. Parent ko SMS ya call se confirm karte hain. Consent wapas lena bhi utna hi aasan hoga.

Photo ke liye mana karne se bachcha event se bahar nahi hoga. Zyada schools aane pe parent account + DigiLocker age check banayenge.

### School ka setup

| Cheez | Pilot mein |
|---|---|
| School account | Admin khud banayega; board affiliation number, principal ka letter, call-back |
| Teacher | Ek coordinator + ek backup, dono 2FA ke saath |
| Student list | CSV: naam, date of birth, class, parent phone, consent reference |
| Student login | School code + username + ek baar ka password. Email ya phone nahi chahiye |
| Booking | Teacher seats book karke consent wale students assign karega |
| NGO ko dikhega | Ginti, event ke din first name, aur zaroori safety baat. Phone nahi |

Health ki details teacher ke paas paper pe rahengi, website pe nahi.

### Event mein safety

- School event band hoga: sirf wahi school aur NGO. Bahar ke adults join nahi kar sakte.
- Har 10 students pe 1 school adult, kam se kam 2. NGO staff isme nahi gina jayega.
- Bachchon se milne wale NGO ke har insaan ka police verification.
- NGO aur student ki private baat, phone exchange ya lift nahi. Sab teacher ke through.
- Group accident insurance, first aid, nearest hospital pehle se tay.
- Abuse ka shak ho toh **seedha police ko** batana kanooni zaroorat hai. Website ka report button uski jagah nahi leta.

| Allowed | Baad mein, risk check ke baad | Kabhi nahi |
|---|---|---|
| Campus mein tree planting, donation ka saaman chhantna, awareness, supervised park cleaning | Beach (paani se door), old-age home | Paani mein jaana, road, height, machine, chemical, disaster site, raat ka event, ghar jaana, paisa maangna |

**Pehla event beach nahi, campus mein.** CBSE ke 2014 circular mein beach tour se pehle District Magistrate ko likhit khabar dena likha hai. State ke rules alag se check karne hain.

### Student account ki limits

- Points wali recommendation band. Sirf teacher ke approve kiye events, date ke order mein.
- Ads, third-party analytics, public profile aur naam se search nahi.
- 18 ka hone pe naya adult consent aur apna login.

## 8. Rewards aur attendance

### Reward

| Verified hours | Kya milega |
|---|---|
| Har event | Certificate |
| 5 | "First Steps" badge |
| 15 | Milestone certificate |
| 30 | Doosra badge |
| 50 | NGO ke sign wala certificate; student ke liye school ka sign bhi |

- Asli time gina jayega, 15 minute tak round down. 30 minute se kam pe kuch nahi; ek din mein max 6 ghante.
- Cash, voucher, streak aur leaderboard nahi. Paise wale reward se fake attendance ka laalach badhta hai, aur CBSE ke hisaab se financial benefit wali activity uske SEWA programme mein nahi gini jaati.
- School marks ya credit ka vaada nahi karenge. Wo school ka faisla hai.
- Hours ke numbers starting values hain, pilot ke baad dekhenge.

### Attendance

1. NGO coordinator phone pe list mein In aur Out mark karega.
2. Adult ke hours NGO ke submit karte hi milenge.
3. Student ke hours **teacher ke confirm karne ke baad** milenge. Teacher chup rahe toh apne aap approve nahi hoga; 3 din pe reminder, 7 din pe admin.
4. Network nahi hai toh printed list, dono ke sign ke saath, 72 ghante mein enter karni hai.

| Fake attendance ka tareeka | Bachav |
|---|---|
| Dost ki attendance | Coordinator chehra-naam dekhega, teacher headcount milayega |
| QR ka screenshot | v1 mein self check-in QR hai hi nahi |
| NGO khud ke logon ko hours de | Us NGO ke member ko us event ke hours nahi milenge |
| Zyada hours likhna | Event ke time se zyada ya overlap wale hours block |
| NGO aur teacher mil jayein | Admin 10% events aur saare flagged events check karega |

Galat attendance 14 din mein report ho sakti hai. Reward wapas lena ho toh nayi minus entry banegi, purani entry kabhi edit nahi hogi. Ek attendance pe reward do baar nahi mil sakta, ye database rokega.

## 9. Event gallery

| Kaam | Kaun |
|---|---|
| Upload aur remove | Event karne wala NGO |
| Private photos dekhna | NGO, us event ke `attended` volunteers, aur school event mein teacher |
| Public karna | NGO choose karega, admin har photo approve karega |
| Remove ki request | Koi bhi; parents ke liye bina login wala form |

- Har event mein max **50 private** aur unme se max **5 public** photos. Gallery ready hone ka ek hi notification.
- School event ki har photo pehle teacher approve karega.
- Pehchaan mein aane wale bachche ki private photo tabhi, jab photo lene aur share karne dono ki consent ho.
- **Public photo mein kisi under-18 ka pehchaan mein aane wala chehra nahi**, consent ho tab bhi. Haath, peeche se, door ka group ya lagaye hue ped theek hain. Naam, school ka naam aur logo nahi.
- Jisko photo nahi chahiye uske liye wristband aur coordinator ke paas list.
- Bachche ya parent ki request pe photo turant chhupegi, 24 ghante mein review.
- Photo se location data hatega, size chhota hoga, original delete hoga. Files private storage mein, 5 minute ke link ke saath.
- NGO suspend ho toh poori gallery chhup jayegi.
- Screenshot rokna possible nahi hai. Users ko saaf batayenge.

Pilot mein photos kam hongi, toh sab insaan check karega. Public launch se pehle automatic nudity check jodna hai.

**Child abuse material mile toh:** turant block karo; download ya forward mat karo; original aur logs surakshit rakho; police ya cybercrime.gov.in pe report karo. Supreme Court ke 15 October 2026 ke order mein **2 ghante** ki limit batayi gayi hai. Iske liye ek zimmedar insaan pehle se tay hona chahiye. Uske baad ki hearing ka result check nahi hua, lawyer se confirm karna hai.

## 10. Donation aur monthly mission (future)

**Abhi iska koi code nahi banega.** Idea: har mahine ek mission, aur jitna paisa jama ho utna kaam.

### Paisa kaun lega

| Stage | Tareeka |
|---|---|
| Kabhi nahi | Kisi ke personal bank account mein. Tax, legal zimmedari aur bharose, teeno ki problem |
| Pilot | Verified partner NGO apne gateway aur bank account mein le. Hum mission dikhayenge aur uske page ka link denge |
| Baad mein | Teri team ki apni Section 8 company. Kharcha lagbhag Rs 14,000-25,000 aur 25-35 working days, vendors ke estimate |

Doosre NGOs ka paisa apne account se ghumana nahi hai. RBI ke rules mein payment company sirf apne registered merchant ke liye paisa le sakti hai.

### Kitne paise mein kitna kaam

Formula: `(jama paisa - gateway fee - fixed kharcha - 10% reserve) / ek unit ka kharcha`

Example: ek ped + 3 saal ki dekhbhal Rs 795 (Odisha govt ka 2025 rate), gateway fee 2.36%. Fixed kharcha Rs 15,000 aur reserve sirf **maana hua** hai; asli quotes se badalna hai.

| Jama | Ped |
|---|---|
| Rs 30,000 | 14, minimum goal se kam |
| Rs 62,500 | 50, minimum goal |
| Rs 1,00,000 | 91 |
| Rs 2,00,000 | 202 |

Beach cleaning per kilo nahi, **per clean-up day** bikegi. Ek din lagbhag Rs 28,000, sarkari guideline ke item rates se nikala hua.

### Rules

- **Kam paisa:** ek baar agle same-type mission mein, ya maangne pe refund.
- **Zyada paisa:** agla tier, phir agla same-type mission.
- **Mission cancel:** default refund.
- Paisa har mahine, par ped monsoon mein lagenge.
- Har mission ka public hisaab: jama, fee, kharcha, bill, bacha hua.
- Ped 6, 12, 24 aur 36 mahine pe ginenge. Kitne mare, ye bhi batayenge.
- Zameen ya beach ki likhit permission mission kholne se pehle.
- Under-18 ko donate button nahi. Donate karne se volunteer hours ya reward nahi.
- Pehle sirf India ka UPI aur domestic cards. Foreign donation FCRA ke baad.
- Card details hum store nahi karenge. Har kharche pe 2 logon ka approval aur bill.

### Kab kya

| Gate | Pehle ye hona chahiye |
|---|---|
| D1. Bina paise ka mission | Photos aur ginti ka proof process chale, asli quotes milein |
| D2. Partner NGO ka link | Lawyer se dekha agreement, tax papers, permissions, refund rules |
| D3. Apni entity | Section 8, PAN, bank account, tax registrations, CA |
| D4. Donation code live | Gateway ki likhit manzoori, payment tests, security review |
| D5. Monthly auto-pay, foreign donation | D4 stable; foreign ke liye FCRA |

## 11. Pages

| Role | Pages |
|---|---|
| Public | Home, events, event detail, NGO profile, safety, terms, privacy, grievance contact, sign-up, login, password reset, certificate check |
| Volunteer | Onboarding, recommended, my events, hours + certificates, event gallery, notifications, profile + privacy |
| Student | School login, my events, hours + certificates, event gallery |
| Teacher | Student list + consent, event booking, attendance confirm, photo approval |
| NGO | Registration + status, dashboard, events, event form, applicants, attendance, gallery, feedback, NGO profile |
| Admin | Dashboard, NGO queue + review, schools, events, photo approval, users, reports, audit log |

## 12. Design

**Direction:** cool steel grey background, midnight charcoal text aur buttons, aur bahut thoda coral orange. Grey aur charcoal shaant aur serious lagte hain, isliye thoda sa coral bhi dhyan kheenchta hai.

**Balance:** 60% background aur white, 30% text, borders aur light surfaces, aur charcoal buttons ya ek dark section mein. Coral sirf logo ki ek patti mein, aur uske alawa ek screen pe max ek baar. Coral text, button ya error ke liye nahi.

```css
:root {
  color-scheme: light;
  --bg: #F4F6F8;  --surface: #FFFFFF;  --surface-subtle: #E9EDF1;
  --border: #CFD6DD;          /* sirf decoration */
  --border-control: #6B7885;  /* inputs, checkboxes */
  --text: #1A2028;  --text-muted: #4D5965;  --on-primary: #FFFFFF;
  --primary: #252E39;  --primary-hover: #3A4654;
  --primary-active: #12171D;  --primary-tint: #E0E6EC;
  --accent: #FF6B45;          /* sirf decoration */
  --success: #2B6B2F;  --success-bg: #EAF4E8;
  --warning: #855000;  --warning-bg: #FFF3D9;
  --error: #B3261E;  --error-hover: #8F1D17;  --error-bg: #FCECEA;
  --info: #2F5597;  --info-bg: #EAF0FA;
  --focus: #252E39;
}
```

Contrast script se check kiya. Normal text ke liye minimum 4.5 chahiye:

| Pair | Ratio | Pair | Ratio |
|---|---|---|---|
| Text / background | 15.13 | Success / tint | 5.73 |
| Muted text / background | 6.61 | Warning / tint | 6.07 |
| White / charcoal button | 13.74 | Error / tint | 5.70 |
| Charcoal / steel tint | 10.93 | Info / tint | 6.40 |
| Coral patti / charcoal | 4.87 | White / error button | 6.54 |

**Rules**

- Font: Mukta (free, English + Hindi). Body 16px, line height 1.6.
- Icons: sirf Lucide. Emoji icon ki jagah nahi.
- Corners: cards, inputs aur buttons 8px; chips 4px.
- Status hamesha icon + text + color ke saath, sirf color se nahi.
- Ek screen pe ek hi filled main button.
- Pehle 360px mobile ke liye design; buttons kam se kam 44px.
- Asli volunteers ki photos, permission ke saath. AI se bane log nahi.
- Gradients, glass effect, glow, aur har cause ka alag color: nahi.
- Nakli numbers, testimonials ya partner logos: nahi.
- Dark mode v1 mein nahi.

## 13. Technology

| Kaam | Choice | Wajah |
|---|---|---|
| Website | Next.js 16, React 19, TypeScript, Tailwind CSS 4 | Frontend aur server ek hi project mein |
| Database | PostgreSQL, Docker mein | Permissions (Row Level Security) database mein hi; koi alag bill nahi |
| Login | Better Auth library, apne hi database mein | Email, username aur 2FA; koi monthly fee nahi |
| Files | Amazon S3, Mumbai, private | Photos aur backups. NGO documents abhi private database mein hain (total 5 GB tak); jagah kam padne lage toh S3 mein le jaayein |
| Hosting | AWS EC2, Mumbai, Docker Compose, private subnet | Neeche dekho |
| Internet se connection | Cloudflare Tunnel, free plan | Server ka koi port internet pe khula nahi; DDoS protection saath mein |
| Email | Amazon SES, Mumbai | Lagbhag $0.10-0.16 per 1,000 emails |
| Bot protection | Cloudflare Turnstile | Free |
| Reminders | Server pe scheduled job | Alag service nahi chahiye |
| Tests | Vitest, Playwright | Logic aur poora flow |

- Next.js 16.5.2 se neeche kabhi nahi, usme December 2026 ke security fixes hain.
- TypeScript 7 ka Next.js ke saath chalna Phase 0 mein check hoga.
- SES shuru mein sirf test mode deta hai. Sabko email bhejne ke liye AWS se approval pehle hi maangna hai.

### Hosting

```text
User -> Cloudflare (DDoS protection, HTTPS)
          |
          |  tunnel: server khud bahar connect karta hai
          v
AWS Mumbai, private subnet (public IP nahi, inbound port nahi)
  EC2 t4g.small, 2 GB RAM
    Docker: cloudflared | Next.js app | PostgreSQL
          |
          +-> S3 (files, backups), SES (email)
```

- PostgreSQL sirf Docker ke andar ke network se khulega.
- SSH band. Server access AWS Session Manager se, 2FA ke saath.
- Server ko bahar jaane ka raasta IPv6 egress-only gateway se milega, jo free hai. Ye **Phase 0 mein test karna hai**. Koi service IPv6 pe na chale toh chhota NAT server lagega, lagbhag $6/month extra.
- Docker image GitHub Actions mein banegi, server pe nahi; 2 GB RAM build ke liye kam hai.
- Containers root user se nahi chalenge. Passwords AWS Parameter Store mein, image ya repo mein nahi.
- Disk aur S3 encrypted. Roz database backup S3 mein, jise server delete nahi kar sakta.

### Kharcha (AWS Mumbai, December 2026)

| Cheez | Per month |
|---|---|
| EC2 t4g.small | $8.18 |
| 30 GB disk | $2.74 |
| S3, snapshots, Docker images | ~$1.50, andaza |
| SES email | ~$0.50, andaza |
| Cloudflare Tunnel + Turnstile | $0 |
| **Total** | **~$13, GST ke saath ~$15** |

Development apne computer pe Docker mein hoga, Rs 0. AWS server pilot se thoda pehle chalu karenge. Domain alag hai, saal mein ek baar.

Jo abhi **nahi** lenge:

| Cheez | Per month | Kab lena hai |
|---|---|---|
| NAT Gateway | ~$45 | Shayad kabhi nahi |
| Load balancer | ~$25 | Jab 2 server hon |
| RDS database | ~$15 + disk | Public launch pe, ya jab database sambhalna mushkil ho |

**Is saste setup ki kami:** ek hi server hai. Wo band hua toh site band, aur backup se wapas laane mein time lagega. Roz ka backup matlab worst case mein 24 ghante ka data ja sakta hai. Event wale din attendance ke baad ek extra backup lenge, aur paper list bhi rahegi. Server ke updates bhi humein khud karne honge.

### Database tables

| Table | Kya rakhegi |
|---|---|
| `profiles` | Naam, city, preferences |
| `private_details` | DOB, phone, emergency contact; alag table taaki galti se leak na ho |
| `admins` | Admin user IDs; browser se access nahi |
| `ngos` | NGO details, status, `verified_until`, aur `owner_id` (abhi ek NGO ka ek hi account) |
| `ngo_documents`, `ngo_reviews` | File ki jaankari aur admin ke decisions |
| `events`, `event_private` | Event; coordinator phone aur meeting link alag table mein |
| `applications` | Join status, answers; unique (event, volunteer) |
| `attendance`, `feedback` | In/out time, NGO aur teacher ka confirm, certificate ID, rating |
| `reward_ledger` | Har hour credit aur wapsi; sirf nayi entry, edit nahi |
| `schools`, `school_members`, `students` | School, teachers, student list |
| `guardian_consents` | Parent ki har choice alag, kab di, kab wapas li |
| `event_photos` | Photo, private/public status, kisne approve ki |
| `reports`, `notifications` | Safety reports, alerts |
| `consents`, `audit_log` | Kis notice pe kab consent diya; important actions |

Verified NGO ke liye (type, state, registration number) unique hoga. State isliye, kyunki alag states mein same number ho sakta hai.

Student login ke liye login library ko email chahiye hota hai, toh username se ek internal nakli email banega jispe kabhi mail nahi jayegi.

**Worldwide ke liye abhi sirf itna:** time UTC mein store, event ka timezone, aur NGO/school/event pe country. Alag desh ke documents, consent age aur currency tab banayenge jab wahan jaana ho.

Donation ki tables abhi nahi banengi.

Join, approve, withdraw aur waitlist promotion database functions se honge, jo event row ko lock karte hain. `confirmed_count` kabhi capacity se upar nahi ja sakta, ye database constraint hai.

## 14. Security

Target: OWASP ASVS 5.0 Level 2, aur OWASP Top 10:2025.

| Khatra | Bachav |
|---|---|
| Koi doosre ka data khol le | Har table pe Row Level Security, aur server pe bhi check |
| Koi khud ko admin ya verified bana le | Browser se ye fields likhne ki permission hi nahi; sign-up data se role kabhi nahi padhenge |
| Admin account hack | Two-factor zaroori, har admin action pe server check karega. Do admins honge. AWS, Cloudflare aur GitHub accounts pe bhi 2FA |
| Server pe seedha attack | Private subnet, koi inbound port nahi, SSH band, har hafte security updates |
| App hack ho jaye | App ka database user limited hoga, Row Level Security bypass nahi kar sakta; AWS permission sirf zaroori cheezon ki |
| NGO documents leak | Private database, koi link share nahi hota: har baar login aur permission check hota hai, aur har view log hota hai |
| Khatarnak file | Type, size aur asli content check; random naam; browser mein open nahi, sirf download |
| Event text mein script | Sirf plain text, https links, strict CSP |
| Spam aur bots | Turnstile, email verification, rate limits, naye NGO ke pehle 3 events admin check karega |
| DDoS | Neeche dekho |
| Email exist karta hai ya nahi, pata chalna | Dono case mein same jawab |
| Secret key leak | Sirf server pe, repo mein secret scanning |
| Data loss | Roz encrypted database backup S3 mein; S3 mein purane versions; restore test |
| Purane packages | Lockfile, Dependabot |
| Logs mein personal data | Sirf IDs |

### Spam aur DDoS

**DDoS na hone ki guarantee koi nahi de sakta.** Goal hai: common attacks jhelna, kharcha control mein rakhna, aur jaldi wapas aana.

- Cloudflare ka free plan DDoS traffic ko server tak aane se pehle rokta hai. Attack ke time "Under Attack" mode chalu kar sakte hain.
- Server ka koi public address nahi hai, toh Cloudflare ko chhod ke seedha attack nahi ho sakta.
- AWS Budget alerts $10, $15 aur $20 pe. **Ye sirf batate hain, bill rokte nahi.** Server ka size fixed hai, isliye attack mein bill apne aap server nahi badhayega.
- Admin ke paas sign-up, upload aur publishing band karne ke switch.
- Site ka traffic Cloudflare se hoke jayega, aur wo use padh sakta hai. Ye privacy notice mein likhna hoga.

| Kaam | Ek account ki limit | Ek internet connection ki limit |
|---|---|---|
| Sign-up | 1 per email | 300 per 5 min, phir captcha |
| Login | 10 galat / 15 min | 300 per 5 min |
| Password reset | 1/min, 5/hour | 300 per 5 min |
| Join | 10/min, 30/day | Nahi |
| Naya NGO event | 5/day, 3 live | Nahi |
| Photo upload | 50/event, 100/day | Nahi |
| Report | 20/day; safety report kabhi block nahi | Sirf captcha |

**School ka WiFi:** poora school ek hi internet connection se aata hai. Isliye limit upar ke table jitni badi hai, classes baari-baari login karengi, aur school ko ban ki jagah captcha dikhega.

Load test sirf apne computer pe karna hai, live site pe nahi.

**Bacha hua risk:** v1 mein antivirus scan nahi hai. Admin documents ko updated system pe hi khole, aur volume badhne pe scanner add karein.

## 15. Legal (India)

Ye research hai, legal advice nahi. **Public launch se pehle lawyer ka review zaroori hai.**

| Topic | Plan |
|---|---|
| DPDP Act | Main rules 13 May 2027 ke aas-paas lagu. Consent, data download, correction aur delete shuru se banayenge |
| Data leak | CERT-In ko 6 ghante mein report; DPDP lagu hone pe Data Protection Board ko 72 ghante mein details |
| Logs | Security events 180 din India mein |
| Bachchon ka data | Parent consent ke rules ki tareekh bhi 13 May 2027 ke aas-paas, par pehle din se follow karenge. School ki chhoot humpe nahi lagti |
| School agreement | School, NGO aur platform ka likhit agreement; bachche khud contract nahi kar sakte |
| Grievance officer | Shayad zaroori. Naam aur contact site pe, 24 ghante mein acknowledge |
| Data kab delete karein | Rejected NGO ke documents 90 din baad (suggestion). Law ke log rules ke saath lawyer confirm kare |
| Women's safety (POSH) | One-day volunteers pe kaise lagta hai, lawyer confirm kare |

## 16. Build phases

Pehle sabke liye general website banegi, phir school wala feature judega. Har phase tab khatam hoga jab uska check pass ho.

| Phase | Kya banega | Kab done maanenge |
|---|---|---|
| 0. Setup | Project, design tokens, database, Docker Compose, CI | Docker mein app aur database chalein; tests CI mein chalein; private subnet se S3, SES aur Cloudflare ka chhota test pass ho |
| 1. Accounts | Login, roles, permissions, admin 2FA | User khud ko admin na bana paye; ek user doosre ka data na dekh paye |
| 2. NGO verification | NGO form, uploads, admin review, emails | Unverified NGO publish na kar paye; documents sirf owner aur admin khol payein |
| 3. Events | Create, edit, cancel, event page | Sirf verified NGO ka approved event dikhe |
| 4. Volunteers | Onboarding, search, recommendations, instant/approval join, waitlist, reminders, feedback | 50 log ek saath last seat lein toh sirf 1 confirm ho |
| 5. Attendance + rewards | In/out, hours, certificates | Do baar submit karne pe bhi reward ek hi baar mile |
| 6. Gallery | Upload, approval, private/public, remove | Jisne attend nahi kiya wo photo na khol paye |
| 7. Safety + privacy | Reports, suspension, audit log, data delete, spam limits | Suspend karte hi event aur gallery chhup jayein |
| 8. School feature | Student list, parent consent, student login, teacher booking aur confirm | Bina consent wala student add ya assign na ho paye; 300 students ek WiFi se login kar payein |
| 9. Pilot | Ek NGO aur ek school: 20-30 students, campus event, 2-3 ghante | Neeche ke pilot targets poore |
| 10. Public launch | Automatic photo check, legal pages, security review, restore test | Launch checklist poori |
| Donation | Section 10 ke gates | Alag approval ke baad |

### Pilot se pehle zaroori

- [ ] Lawyer ne parent form, privacy notice aur agreement dekha
- [ ] State ke school-trip rules check hue
- [ ] NGO ke har on-site insaan ka police verification
- [ ] Group accident insurance
- [ ] 2 school adults, hospital aur emergency contacts tay
- [ ] Safety report ka zimmedar insaan tay
- [ ] Do admins 2FA ke saath, backup restore aur security review ho chuka
- [ ] Bina bachchon ke ek dry run

### Pilot targets

| Cheez | Target |
|---|---|
| Data upload se pehle consent | 100% |
| Consent forms wapas aaye | 70%+ |
| Book kiye students aaye | 80%+ |
| Teacher aur NGO ki attendance match | 95%+ |
| Serious incident ya data leak | 0 |
| School aur NGO dobara karna chahein | Dono haan |

Ek bhi consent missing ho ya adult kam padein, toh event nahi hoga.

### Public launch checklist

- [ ] Har table pe permissions tested, allowed aur denied dono
- [ ] Secret key browser code mein nahi
- [ ] Rate limits aur Turnstile tested
- [ ] Database aur files ka restore karke dekha
- [ ] Email domain setup (SPF, DKIM, DMARC)
- [ ] Privacy notice, terms, grievance contact, account delete live
- [ ] Data leak aur traffic attack pe kya karna hai, likha hua
- [ ] Lawyer ka sign-off
- [ ] Bahar ke kisi insaan se security review

## 17. AI agents

Research ke 8 agents ka kaam ho gaya: NGO verification, volunteer/event flow, design, architecture/security, school/under-18, rewards/attendance, donation, aur gallery/DDoS. Build ke liye 4 agents `.claude/agents/` mein hain:

| Agent | Kaam | Code badal sakta hai? |
|---|---|---|
| `backend-builder` | Database, permissions, server logic | Haan |
| `ui-builder` | Pages aur components, section 12 ke hisaab se | Haan |
| `security-reviewer` | Har phase ke baad security check | Nahi, sirf report |
| `qa-tester` | Tests likhna, poora flow chalana | Sirf tests |

Har phase ka order: backend → UI → QA → security review → fixes. Jisne code likha, wahi use approve nahi karega.

## 18. Baad ke liye

SMS/WhatsApp reminders (sabse pehle), QR check-in, recurring events aur shifts, parent accounts, 13 saal ke students, bahut saare schools ka self sign-up, sponsor vouchers, teams, chat, public NGO ratings, Hindi website, map view, mobile app, donations, doosre desh.

## 19. Jo abhi confirm nahi hai

- Kisi govt portal (Darpan, MCA, Income Tax) ko live test nahi kiya. Phase 2 se pehle haath se check karna hai. MCA ke liye shayad login lage.
- State ke school-trip rules news reports se mile hain, official copy se nahi.
- Supreme Court ke 15 October 2026 order ke baad 10 December ki hearing ka result nahi dekha.
- Section 8 company ka kharcha aur donation ke tax rules CA se confirm karne hain.
- Reward hours, photo limits aur rate limits starting values hain.
- Colors ka contrast calculate hua hai, par asli screen pe abhi dekha nahi.
- Prices 23 December 2026 ke hain, tax alag.

## Sources

- **NGO:** [NGO Darpan](https://ngodarpan.gov.in), [Darpan FAQ](https://ngodarpan.gov.in/index.php/home/faq), [PAN FAQ](https://incometaxindia.gov.in/documents/d/guest/faqs-on-permanent-account-number), [Income-tax Act 2025 changes](https://taxguru.in/income-tax/trust-registration-renewal-income-tax-act-2025-form-105-documents-required.html), [Aadhaar Act](https://uidai.gov.in/images/Aadhaar_Act_2016_English.pdf), [Goodstack verification](https://support.google.com/nonprofits/answer/12016036)
- **Volunteer aur events:** [Golden event form](https://support.goldenvolunteer.com/knowledge_base/quick-start-guide-for-organizers), [Eventbrite waitlist](https://www.eventbrite.com/features/waitlist/), [SMS reminder study](https://doi.org/10.1057/s41309-022-00157-0), [POSH Act](https://delhipolice.gov.in/doc/POSH/POSH_ActRulesSO.pdf)
- **School aur bachche:** [DPDP Rules gazette](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), [CBSE safety measures 2014](https://cbseacademic.nic.in/web_material/Circulars/2014/40_Standard_Safety_Measures.pdf), [CBSE SEWA](https://cbseacademic.nic.in/web_material/CurriculumMain26/Sec/Work_Experience_Sec_2025-26.pdf), [POCSO Act](https://jharkhandhighcourt.nic.in/jjcpocso/act-rules/AA2012-32.pdf), [POCSO Rules](https://mphc.gov.in/PDF/web_pdf/JJC/LAW%20&%20POLICY/ACT%20&%20RULES/Other%20Child%20related%20Legislations/POCSO%20Rules,%202020.pdf)
- **Gallery:** [NSPCC photo guidance](https://learning.nspcc.org.uk/online-safety/photographing-and-filming-children), [Supreme Court order, October 2026](https://www.verdictum.in/pdf_upload/2026/10/17/41028202652475330judgement15-oct-2026watermark-1786338.pdf)
- **Donation:** [Odisha plantation rates 2025](https://odishaforest.in/admin/data/documents/publication_file_1417870605.pdf), [Govt beach clean-up guidelines](https://beachcleanup.ncscm.res.in/bc/resources/pdf/guidelines.pdf), [RBI payment aggregator rules](https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896), [Razorpay pricing](https://razorpay.com/pricing/), [FCRA rules review](https://prsindia.org/files/bills_acts/bills_parliament/2026/FCRA_2026_Rules_and_Regulations_Review.pdf)
- **Hosting:** [AWS price list, Mumbai](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/ap-south-1/index.csv), [Egress-only gateway](https://docs.aws.amazon.com/vpc/latest/userguide/egress-only-internet-gateway.html), [CloudFront plans](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html), [AWS credits](https://aws.amazon.com/free/faqs/), [SES pricing](https://aws.amazon.com/ses/pricing/)
- **Technology:** [Next.js support](https://nextjs.org/support-policy), [December security release](https://nextjs.org/blog/december-2026-security-release)
- **Security aur law:** [OWASP Top 10:2025](https://top10.owasp.org/2025/), [ASVS](https://asvs.owasp.org/), [DPDP Act](https://prsindia.org/files/bills_acts/bills_parliament/2023/Digital_Personal_Data_Protection_Act,_2023.pdf), [DPDP Rules, third-party copy](https://kavachprivacy.in/rules), [CERT-In directions](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf), [IT Rules 2026 changes](https://www.amsshardul.com/wp-content/uploads/2026/02/Legislative-Update-IT-Rules-Amendment.pdf)
