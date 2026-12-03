/**
 * FILE: config/contentSections.js — What staff can edit on each public page (Page 6)
 *
 * PURPOSE: The fixed list of editable text on each page. Staff change the words, never the layout:
 *          each page has set sections, each section has set fields, and every field has a length limit.
 *          There is no way to add a section, a field or a page from the browser.
 *
 * STORAGE: one content_items row per page (entity_type 'page', slug = the page key, e.g. 'home').
 *          Every save adds a content_versions row whose body is { section: { field: 'text' } }.
 *          db/seeds/08_site_content.js creates version 1 from the defaults below.
 *
 * DEFAULTS: the text the page showed before it became editable. Public pages fall back to them when
 *           the database is unavailable or a field is missing (e.g. a field added after a version was
 *           saved), so a page always has something to show.
 *
 * FIELD TYPES (line and text are plain text; whitespace and line breaks collapse to single spaces, and
 *              views print them with <%= %>, so typed HTML shows as text):
 *   line   one-line input
 *   text   a few sentences, shown as one paragraph (textarea in the form)
 *   toggle a checkbox, stored as 'yes' or 'no' (default is one of those). Never empty, no length limit.
 *   image  a photo in a fixed place on the page, stored as { photo_id, alt }. photo_id null = the original
 *          photo (default.src, shipped in public/images). An upload is cropped to the field's slot
 *          { width, height } (fixed shape) and saved as a photos row (models/photo.model.js), so it shows on
 *          Photos & consent (Page 7) and follows the consent rule: publishing is refused until its consent
 *          is OK, and the public page shows the original photo instead whenever it stops being OK
 *          (services/pagePhotos.service.js). alt is the description for screen readers, required unless
 *          the field is decorative (a background behind text, which screen readers skip).
 *          Form inputs: <name>__file, <name>__alt, <name>__photo_id (hidden), <name>__reset, <name>__no_people.
 *
 * ADDING A FIELD: add it here with a default, use content.<section>.<field> in the view.
 *
 * IMPACT NUMBERS (Home sections 'impact' and 'metric_<key>'): the words around "Our impact so far" and which
 *          numbers it shows. The numbers themselves always come from headline_results (approved field
 *          reports, Page 10) and can't be typed in here. Each metric has a section 'metric_<key>' { show, label },
 *          where <key> is a metric key in services/resultsCalculator.service.js METRICS (see METRIC_SECTIONS).
 *          These were once their own page, 'results'; db/migrations/20261205000000_home_impact_text.js moved
 *          its saved text into Home.
 * ADDING A PAGE: add it here, then give controllers/cms.controller.js a preview renderer for it.
 *
 * USED BY: services/versioning.service.js, controllers/cms.controller.js, the public controllers,
 *          db/seeds/08_site_content.js
 */

// Impact numbers on the home page: one section per organization-wide metric (resultsCalculator METRICS),
// in the order the strip shows them. what: how the number is counted, shown to staff as a hint.
const METRIC_SECTIONS = [
  { key: 'people_served', label: 'People served', what: 'The total of "people served" on every approved report.' },
  { key: 'site_visits', label: 'Site visits', what: 'The number of approved site visit reports.' },
  { key: 'businesses_supported', label: 'Businesses supported', what: 'Businesses with at least one approved report.' },
  { key: 'jobs_created', label: 'Jobs at supported businesses', what: 'Employees at each supported business, from its latest approved monthly figures, added together.' },
  { key: 'revenue_generated', label: 'Revenue generated', what: 'Monthly revenue of supported businesses, added up. Shown in SBD.' },
].map((m) => ({
  key: `metric_${m.key}`,
  label: `Number: ${m.label}`,
  hint: `${m.what} The number itself can't be changed here. Even when ticked, it stays hidden while it's zero.`,
  fields: [
    { key: 'show', label: 'Show this number on the home page', type: 'toggle', default: 'yes' },
    { key: 'label', label: 'Label above the number', type: 'line', maxLength: 50, default: m.label },
  ],
}));

const PAGES = {
  home: {
    label: 'Home page',
    path: '/',
    summary: 'The first page visitors see: the top banner, who we are, our impact so far, and the headings above projects and stories.',
    sections: [
      {
        key: 'hero',
        label: 'Top banner',
        hint: 'The photo and text at the very top of the page. The two buttons stay the same.',
        fields: [
          { key: 'photo', label: 'Banner photo', type: 'image', decorative: true, slot: { width: 2400, height: 1350 }, hint: 'Shown behind the heading, darkened on the left so the text stays readable. Wide photos work best; the edges may be trimmed on phones.', default: { src: '/images/hero.jpg', alt: '' } },
          { key: 'eyebrow', label: 'Tagline', type: 'line', maxLength: 60, default: 'Rising Together, Caring Forever' },
          { key: 'title', label: 'Main heading', type: 'line', maxLength: 120, default: 'Helping Solomon Islands families rise, one family at a time.' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 400, rows: 3, default: 'We bridge the gap between need and opportunity with education support, safe homes, clean water and humanitarian aid, so families can live with dignity, faith and self-reliance.' },
        ],
      },
      {
        key: 'about',
        label: 'Who we are',
        hint: 'Shown just below the banner, above the three pillar cards.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Who we are' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 120, default: 'Rooted in faith, focused on what lasts.' },
          { key: 'body', label: 'Paragraph', type: 'text', maxLength: 1000, rows: 6, default: 'Solomon Rise and Care Association is a registered charitable trust based in Honiara. We work alongside local congregations of The Church of Jesus Christ of Latter-day Saints, whose leaders and volunteers help us find the families most in need. Most of the families we serve are Church members, and we also help neighbors in the wider community when local Church leaders ask us to. Our faith guides the work, and we aim for lasting change, one family at a time.' },
        ],
      },
      {
        key: 'impact',
        label: 'Our impact so far',
        hint: 'The band of numbers below "Who we are". It only appears once approved field reports have given a number above zero. The numbers themselves come only from approved field reports; below you can choose which ones show and rename them.',
        fields: [
          { key: 'heading', label: 'Heading', type: 'line', maxLength: 60, default: 'Our impact so far' },
          { key: 'note', label: 'Note under the numbers', type: 'text', maxLength: 200, rows: 2, default: 'Counted only from field reports our staff have checked and approved.' },
        ],
      },
      ...METRIC_SECTIONS,
      {
        key: 'projects',
        label: 'Projects heading',
        hint: 'The heading above the map. The projects themselves are managed separately.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Our projects' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Across the islands' },
        ],
      },
      {
        key: 'stories',
        label: 'Stories heading',
        hint: 'The heading above the stories. The stories themselves are managed separately.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Stories' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Families and workers, in their own words' },
          { key: 'empty', label: 'Message when there are no stories yet', type: 'text', maxLength: 200, rows: 2, default: 'Stories from the families and workers we serve will be shared here soon.' },
        ],
      },
      {
        key: 'cta',
        label: 'Closing invitation',
        hint: 'The box near the bottom of the page. The "Get Involved" button stays the same.',
        fields: [
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Your support goes further here.' },
          { key: 'body', label: 'Paragraph', type: 'text', maxLength: 300, rows: 3, default: "Give, volunteer, partner or sponsor a project. Tell us how you'd like to help and our team will reach out." },
        ],
      },
    ],
  },

  about: {
    label: 'About page',
    path: '/about',
    summary: 'Who SRCA is: the founders, what we do, how we work, our values and our team.',
    sections: [
      {
        key: 'hero',
        label: 'Top banner',
        hint: 'The heading and introduction at the top of the page.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'About us' },
          { key: 'title', label: 'Main heading', type: 'line', maxLength: 120, default: 'Bridging the gap between need and opportunity.' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 400, rows: 3, default: 'Solomon Rise and Care Association is a registered charitable trust in Honiara. We help families in the Solomon Islands live with dignity, faith and self-reliance, one family at a time.' },
        ],
      },
      {
        key: 'founders',
        label: 'Our founders',
        hint: 'The founders’ photo and the text next to it.',
        fields: [
          { key: 'photo', label: 'Photo', type: 'image', slot: { width: 1600, height: 1200 }, default: { src: '/images/founders.jpg', alt: 'Corey and Janis Lindley with a family and village children in front of a new water tank' } },
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Our founders' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Corey and Janis Lindley' },
          { key: 'caption', label: 'Photo caption', type: 'text', maxLength: 200, rows: 2, default: 'Corey and Janis with a family and neighborhood children at a newly installed water tank.' },
          { key: 'p1', label: 'First paragraph (larger text)', type: 'text', maxLength: 800, rows: 5, default: 'Corey and Janis Lindley have spent decades helping families around the world build lives of dignity and self-reliance. Together, and with the support of local Solomon Islander citizens, they founded and continue to fund Solomon Rise & Care Association (SRCA) to solve the complex set of humanitarian issues they observed while living in the Solomon Islands on an 18-month mission for The Church of Jesus Christ of Latter-day Saints.' },
          { key: 'p2', label: 'Second paragraph', type: 'text', maxLength: 800, rows: 5, default: 'Corey built his career scaling multiple billion-dollar businesses in the wellness industry, including Nu Skin Enterprises (NYSE: NUS), where he was CFO, and doTERRA International, where he served as both CFO and CEO. Janis previously founded and supports several charities, including Bridle Up Hope Mapleton, an equine therapy non-profit that blends the healing power of connecting with horses with the proven principles of The 7 Habits® to create life-changing experiences for girls and women.' },
          { key: 'p3', label: 'Third paragraph', type: 'text', maxLength: 600, rows: 4, default: 'They love the people in the Solomon Islands and know that God loves them too. They feel a deep sense of stewardship over the resources that God has blessed them with and are committed to using a portion of those resources to help uplift communities in the Solomon Islands.' },
          { key: 'p4', label: 'Fourth paragraph', type: 'text', maxLength: 400, rows: 3, default: 'Corey and Janis have 8 children and 31 grandchildren, and they enjoy running, horse riding, golf, and spending time with their family.' },
        ],
      },
      {
        key: 'work',
        label: 'What we do',
        hint: 'The heading and introduction above the four photo cards.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'What we do' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Serving vulnerable families and communities' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 300, rows: 3, default: 'We also give humanitarian aid during emergencies and disasters, working with The Church of Jesus Christ of Latter-day Saints and charitable donors.' },
        ],
      },
      {
        key: 'work_education',
        label: 'Card: Education support',
        hint: 'The first photo card under "What we do".',
        fields: [
          { key: 'photo', label: 'Card photo', type: 'image', slot: { width: 1200, height: 900 }, default: { src: '/images/work-education.jpg', alt: 'Students in green school uniforms gathered outside their school with visitors' } },
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 50, default: 'Education support' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 200, rows: 2, default: 'Tuition, uniforms and books for children and youth from nursery to Form 7, plus mentoring for students.' },
        ],
      },
      {
        key: 'work_housing',
        label: 'Card: Safe homes',
        hint: 'The second photo card under "What we do".',
        fields: [
          { key: 'photo', label: 'Card photo', type: 'image', slot: { width: 1200, height: 900 }, default: { src: '/images/work-housing.jpg', alt: 'A repaired home on stilts with a new blue wall, porch and water tank' } },
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 50, default: 'Safe homes' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 200, rows: 2, default: 'Repairs that turn shelters into safe, dignified homes for widows, the elderly and single parents.' },
        ],
      },
      {
        key: 'work_water',
        label: 'Card: Clean water',
        hint: 'The third photo card under "What we do".',
        fields: [
          { key: 'photo', label: 'Card photo', type: 'image', slot: { width: 1200, height: 900 }, default: { src: '/images/work-water.jpg', alt: 'Children and adults standing in front of a large new rainwater tank' } },
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 50, default: 'Clean water' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 200, rows: 2, default: 'Water tanks, washing sinks and sanitation so families have safe water close to home.' },
        ],
      },
      {
        key: 'work_jobs',
        label: 'Card: Local jobs',
        hint: 'The fourth photo card under "What we do".',
        fields: [
          { key: 'photo', label: 'Card photo', type: 'image', slot: { width: 1200, height: 900 }, default: { src: '/images/work-jobs.jpg', alt: 'A local work crew in front of a new bathroom and water tank they built' } },
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 50, default: 'Local jobs' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 200, rows: 2, default: 'We hire local Church members to work on our projects, so the work provides both an income and a chance to serve.' },
        ],
      },
      {
        key: 'how',
        label: 'How we work',
        hint: 'The text and the village photo next to it. The "See how we use what we receive" link stays the same.',
        fields: [
          { key: 'photo', label: 'Photo', type: 'image', slot: { width: 1600, height: 1200 }, default: { src: '/images/about-community.jpg', alt: 'Corey and Janis Lindley with families from a coastal village, gathered under a large tree on the beach' } },
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'How we work' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Guided by faith, accountable to donors' },
          { key: 'p1', label: 'First paragraph (larger text)', type: 'text', maxLength: 600, rows: 4, default: 'Leaders and volunteers in local congregations know the families in their area, and they help us find those most in need. Most of the families we serve are members of The Church of Jesus Christ of Latter-day Saints, and we also help neighbors in the wider community when local Church leaders ask us to.' },
          { key: 'p2', label: 'Second paragraph', type: 'text', maxLength: 600, rows: 4, default: 'A committee guides decisions in consultation with donors and partners. Our funding comes mainly from the Lindley family, with support from other donors. We report to donors and authorities every month, and every expense is reviewed and approved.' },
          { key: 'caption', label: 'Photo caption', type: 'text', maxLength: 200, rows: 2, default: 'Corey and Janis with a village community.' },
        ],
      },
      {
        key: 'values',
        label: 'Our values',
        hint: 'The list of five values under "How we work".',
        fields: [
          { key: 'heading', label: 'Heading', type: 'line', maxLength: 60, default: 'Our values' },
          { key: 'v1_name', label: 'Value 1', type: 'line', maxLength: 40, default: 'Faith in action' },
          { key: 'v1_body', label: 'Value 1 meaning', type: 'line', maxLength: 150, default: 'Our faith in Jesus Christ moves us to serve others.' },
          { key: 'v2_name', label: 'Value 2', type: 'line', maxLength: 40, default: 'Compassion' },
          { key: 'v2_body', label: 'Value 2 meaning', type: 'line', maxLength: 150, default: 'We listen with empathy and act with respect.' },
          { key: 'v3_name', label: 'Value 3', type: 'line', maxLength: 40, default: 'Integrity' },
          { key: 'v3_body', label: 'Value 3 meaning', type: 'line', maxLength: 150, default: 'Honesty and accountability guide all decisions.' },
          { key: 'v4_name', label: 'Value 4', type: 'line', maxLength: 40, default: 'Self-reliance' },
          { key: 'v4_body', label: 'Value 4 meaning', type: 'line', maxLength: 150, default: 'We build capacity for families to sustain their own progress.' },
          { key: 'v5_name', label: 'Value 5', type: 'line', maxLength: 40, default: 'Family-centred support' },
          { key: 'v5_body', label: 'Value 5 meaning', type: 'line', maxLength: 150, default: 'Strong families are the foundation of strong communities.' },
        ],
      },
      {
        key: 'team',
        label: 'Our team',
        hint: 'The team photo and the text above it.',
        fields: [
          { key: 'photo', label: 'Team photo', type: 'image', slot: { width: 1600, height: 1200 }, default: { src: '/images/office-team.jpg', alt: 'SRCA staff members posing together in the Honiara office' } },
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Our team' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'The people behind the work' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 300, rows: 3, default: 'Our Honiara staff plan projects, work with local congregations to reach families, and keep the records behind our monthly reports.' },
          { key: 'caption', label: 'Photo caption', type: 'text', maxLength: 200, rows: 2, default: 'Our team at the SRCA office in Honiara.' },
        ],
      },
      {
        key: 'cta',
        label: 'Closing invitation',
        hint: 'The box at the bottom of the page. The "Get Involved" button stays the same.',
        fields: [
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Help a family rise.' },
          { key: 'body', label: 'Paragraph', type: 'text', maxLength: 300, rows: 3, default: "Give, volunteer, partner or sponsor a project. Tell us how you'd like to help and our team will reach out." },
        ],
      },
    ],
  },

  involved: {
    label: 'Get Involved page',
    path: '/get-involved',
    summary: 'Where help goes and how to reach out. The inquiry form itself stays the same.',
    sections: [
      {
        key: 'hero',
        label: 'Top banner',
        hint: 'The heading and introduction at the top of the page. The two buttons stay the same.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Get involved' },
          { key: 'title', label: 'Main heading', type: 'line', maxLength: 120, default: 'Help meet real needs across the Solomon Islands.' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 400, rows: 3, default: "Give, volunteer, partner or sponsor a project. Tell us how you'd like to help and our team will reach out to find the right fit." },
        ],
      },
      {
        key: 'needs',
        label: 'Where your help goes',
        hint: 'The heading and introduction above the three cards.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Where your help goes' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'What your support makes possible' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 500, rows: 4, default: 'Leaders and volunteers in local congregations know the families in their area and help us reach those who need it most. Most of the families we serve are members of The Church of Jesus Christ of Latter-day Saints, and we also help neighbors in the wider community when local Church leaders ask us to.' },
        ],
      },
      {
        key: 'need_education',
        label: 'Card: Education',
        hint: 'The Education card. Its label, colour and "Help with" link stay the same.',
        fields: [
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 60, default: 'Keeping children in school' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 300, rows: 3, default: 'We pay tuition and provide uniforms and books, so children from families without a steady income can keep learning from nursery through Form 7.' },
          { key: 'help1', label: 'Way to help 1', type: 'line', maxLength: 80, default: "Sponsor a student's tuition" },
          { key: 'help2', label: 'Way to help 2', type: 'line', maxLength: 80, default: 'Fund uniforms, books and supplies' },
          { key: 'help3', label: 'Way to help 3', type: 'line', maxLength: 80, default: 'Mentor a student' },
        ],
      },
      {
        key: 'need_basic_needs',
        label: 'Card: Basic needs',
        hint: 'The safe homes and clean water card.',
        fields: [
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 60, default: 'Safe homes and clean water' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 300, rows: 3, default: 'We repair homes for widows, elderly people and single parents, and install water tanks and washing sinks so families have safe water close to home.' },
          { key: 'help1', label: 'Way to help 1', type: 'line', maxLength: 80, default: 'Fund a water tank or washing sink' },
          { key: 'help2', label: 'Way to help 2', type: 'line', maxLength: 80, default: 'Support a home repair for a vulnerable family' },
          { key: 'help3', label: 'Way to help 3', type: 'line', maxLength: 80, default: 'Give to emergency relief after disasters' },
        ],
      },
      {
        key: 'need_jobs',
        label: 'Card: Jobs',
        hint: 'The paid work card.',
        fields: [
          { key: 'title', label: 'Card heading', type: 'line', maxLength: 60, default: 'Paid work that lasts' },
          { key: 'body', label: 'Card text', type: 'text', maxLength: 300, rows: 3, default: 'Our projects hire local workers, so families earn a steady income and build skills to provide for themselves.' },
          { key: 'help1', label: 'Way to help 1', type: 'line', maxLength: 80, default: 'Fund paid work on SRCA projects' },
          { key: 'help2', label: 'Way to help 2', type: 'line', maxLength: 80, default: 'Share your skills or training' },
          { key: 'help3', label: 'Way to help 3', type: 'line', maxLength: 80, default: 'Help build long-term funding' },
        ],
      },
      {
        key: 'inquiry',
        label: 'Reach out',
        hint: 'Next to the inquiry form. The form, its questions and its thank-you message stay the same.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Reach out' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: "Tell us how you'd like to help" },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 300, rows: 2, default: 'Share a few details and a member of our team will contact you.' },
          { key: 'steps_heading', label: 'Steps heading', type: 'line', maxLength: 60, default: 'What happens next' },
          { key: 'step1_title', label: 'Step 1 (bold part)', type: 'line', maxLength: 60, default: 'We read every message.' },
          { key: 'step1_body', label: 'Step 1 (rest)', type: 'line', maxLength: 150, default: 'Your details go straight to our team.' },
          { key: 'step2_title', label: 'Step 2 (bold part)', type: 'line', maxLength: 60, default: 'We reach out.' },
          { key: 'step2_body', label: 'Step 2 (rest)', type: 'line', maxLength: 150, default: 'Someone from SRCA contacts you by email or phone.' },
          { key: 'step3_title', label: 'Step 3 (bold part)', type: 'line', maxLength: 60, default: 'We find the right fit.' },
          { key: 'step3_body', label: 'Step 3 (rest)', type: 'line', maxLength: 150, default: 'Together we match your help to a current need.' },
        ],
      },
    ],
  },

  transparency: {
    label: 'Transparency page',
    path: '/transparency',
    summary: 'The top of the page, the words around the business profiles and documents, and the closing invitation. Each business is edited under Business profiles, each document under Documents.',
    sections: [
      {
        key: 'hero',
        label: 'Top banner',
        hint: 'The heading and introduction at the top of the page. The two buttons stay the same.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Transparency' },
          { key: 'title', label: 'Main heading', type: 'line', maxLength: 120, default: 'See what your support builds, and where every dollar goes.' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 400, rows: 3, default: 'We share how our businesses are growing, how we spend what we receive, and the documents that govern how we work.' },
        ],
      },
      {
        key: 'businesses',
        label: 'Our businesses',
        hint: 'The heading above the business cards. The page shows the 8 most recently added businesses: 3 at first, the rest after the “Load more” button.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Our businesses' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Local businesses built to last' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 300, rows: 3, default: 'Each business starts with SRCA support and works toward covering its own costs, so jobs stay in the community.' },
          { key: 'empty', label: 'Message when no businesses are shown', type: 'text', maxLength: 200, rows: 2, default: 'Our business profiles will be listed here soon.' },
          { key: 'load_more', label: '“Load more” button', type: 'line', maxLength: 40, default: 'Load more businesses' },
        ],
      },
      {
        key: 'card',
        label: 'Business card labels',
        hint: 'The labels on every business card. The figures come from approved monthly figures, entered on each business’s page under Business profiles.',
        fields: [
          { key: 'employed', label: 'Employees label', type: 'line', maxLength: 40, default: 'People employed' },
          { key: 'started', label: 'Start date label', type: 'line', maxLength: 40, default: 'Started' },
          { key: 'progress', label: 'Progress bar label', type: 'line', maxLength: 60, default: 'Progress toward self-sustaining' },
          { key: 'not_reported', label: 'When no employee figure has been reported', type: 'line', maxLength: 40, default: 'Not reported yet' },
          { key: 'no_figures', label: 'When no progress figure has been reported', type: 'line', maxLength: 40, default: 'No figures yet' },
          { key: 'asof', label: 'Note after the date of the figures', type: 'line', maxLength: 100, default: 'from approved field reports.' },
        ],
      },
      {
        key: 'documents',
        label: 'Annual reports and governance documents',
        hint: 'The headings in "How we use what we receive", and what each card says while it has no documents. The documents themselves are added under Documents.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Accountability' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'How we use what we receive' },
          { key: 'reports_heading', label: 'Annual reports card heading', type: 'line', maxLength: 60, default: 'Annual reports' },
          { key: 'reports_empty', label: 'When no annual reports are published', type: 'text', maxLength: 200, rows: 2, default: 'Our annual reports will be published here.' },
          { key: 'governance_heading', label: 'Governance card heading', type: 'line', maxLength: 60, default: 'Governance documents' },
          { key: 'governance_empty', label: 'When no governance documents are published', type: 'text', maxLength: 200, rows: 2, default: 'Our governance documents will be published here.' },
        ],
      },
      {
        key: 'cta',
        label: 'Closing invitation',
        hint: 'The box at the bottom of the page. The "Get Involved" button stays the same.',
        fields: [
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Your support goes further here.' },
          { key: 'body', label: 'Paragraph', type: 'text', maxLength: 300, rows: 3, default: "Give, volunteer, partner or sponsor a project. Tell us how you'd like to help and our team will reach out." },
        ],
      },
    ],
  },
};

const pageKeys = Object.keys(PAGES);
const getPage = (key) => (Object.hasOwn(PAGES, key) ? PAGES[key] : null);

// Form input name for a field: "hero__title" (the body parser doesn't build nested objects).
const inputName = (section, field) => `${section.key}__${field.key}`;

// Plain text only: drop control characters, collapse all whitespace (line breaks included) to one space.
function cleanText(value) {
  return (typeof value === 'string' ? value : '')
    .normalize('NFC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ') // eslint-disable-line no-control-regex
    .replace(/\s+/g, ' ')
    .trim();
}

// Length as people count it (an emoji or accented letter is one character).
const charCount = (s) => [...s].length;

const ALT_MAX_LENGTH = 250; // an image's description for screen readers
const photoIdOf = (v) => (Number.isInteger(v) && v > 0 ? v : (/^\d{1,9}$/.test(String(v ?? '')) && Number(v) > 0 ? Number(v) : null));

// An image field's stored value: { photo_id (null = the original photo), alt }.
function imageValue(f, v) {
  const photoId = photoIdOf(v?.photo_id);
  if (f.decorative) return { photo_id: photoId, alt: '' };
  return { photo_id: photoId, alt: typeof v?.alt === 'string' && v.alt.trim() ? v.alt : f.default.alt };
}
const fieldDefault = (f) => (f.type === 'image' ? { photo_id: null, alt: f.decorative ? '' : f.default.alt } : f.default);

// The page's default body: { section: { field: default } }.
function defaultBody(pageKey) {
  return Object.fromEntries(getPage(pageKey).sections.map((s) => [
    s.key, Object.fromEntries(s.fields.map((f) => [f.key, fieldDefault(f)])),
  ]));
}

// A stored body reduced to the current fields, with defaults for anything missing or empty.
// Unknown sections/fields in old versions are dropped, so a view only ever sees known keys.
function withDefaults(pageKey, body) {
  const src = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(getPage(pageKey).sections.map((s) => [
    s.key, Object.fromEntries(s.fields.map((f) => {
      const v = src[s.key]?.[f.key];
      if (f.type === 'image') return [f.key, imageValue(f, v)];
      return [f.key, typeof v === 'string' && v.trim() ? v : f.default];
    })),
  ]));
}

// Every image field of a page: [{ section, field, name (input name) }].
function imageFields(pageKey) {
  return getPage(pageKey).sections.flatMap((s) => s.fields.filter((f) => f.type === 'image')
    .map((f) => ({ section: s, field: f, name: inputName(s, f) })));
}

// Reads a submitted form into { values (body shape), errors { inputName: message } }.
// A toggle is 'yes' when its checkbox was ticked (browsers send nothing for an unticked box).
// An image keeps the photo it had (hidden <name>__photo_id) unless "use the original photo" (<name>__reset)
// is ticked; a newly uploaded file is handled by the controller (controllers/cms.controller.js saveDraft).
function readForm(pageKey, formBody) {
  const values = {};
  const errors = {};
  for (const s of getPage(pageKey).sections) {
    values[s.key] = {};
    for (const f of s.fields) {
      const name = inputName(s, f);
      if (f.type === 'toggle') {
        values[s.key][f.key] = formBody?.[name] === 'yes' ? 'yes' : 'no';
        continue;
      }
      if (f.type === 'image') {
        const reset = formBody?.[`${name}__reset`] === 'yes';
        const photoId = reset ? null : photoIdOf(formBody?.[`${name}__photo_id`]);
        if (f.decorative) {
          values[s.key][f.key] = { photo_id: photoId, alt: '' };
          continue;
        }
        // Going back to the original photo brings back its own description.
        const alt = reset ? f.default.alt : cleanText(formBody?.[`${name}__alt`]);
        values[s.key][f.key] = { photo_id: photoId, alt };
        if (!alt) errors[`${name}__alt`] = 'Describe the photo for people who can’t see it.';
        else if (charCount(alt) > ALT_MAX_LENGTH) errors[`${name}__alt`] = `Keep this to ${ALT_MAX_LENGTH} characters or fewer (it’s ${charCount(alt)} now).`;
        continue;
      }
      const text = cleanText(formBody?.[name]);
      values[s.key][f.key] = text;
      if (!text) errors[name] = 'This can’t be empty.';
      else if (charCount(text) > f.maxLength) errors[name] = `Keep this to ${f.maxLength} characters or fewer (it’s ${charCount(text)} now).`;
    }
  }
  return { values, errors };
}

// Labels of the fields that differ between two bodies, e.g. ['Top banner: Main heading'].
function changedFields(pageKey, before, after) {
  const a = withDefaults(pageKey, before);
  const b = withDefaults(pageKey, after);
  const out = [];
  for (const s of getPage(pageKey).sections) {
    for (const f of s.fields) {
      if (f.type === 'image') {
        const [x, y] = [a[s.key][f.key], b[s.key][f.key]];
        if (x.photo_id !== y.photo_id) out.push(`${s.label}: ${f.label}${y.photo_id ? '' : ' (back to the original)'}`);
        else if (x.alt !== y.alt) out.push(`${s.label}: ${f.label} description`);
        continue;
      }
      if (a[s.key][f.key] === b[s.key][f.key]) continue;
      // A toggle says which way it went, e.g. "Number: Site visits: hidden".
      if (f.type === 'toggle') out.push(`${s.label}: ${b[s.key][f.key] === 'yes' ? 'shown' : 'hidden'}`);
      else out.push(`${s.label}: ${f.label}`);
    }
  }
  return out;
}

module.exports = {
  PAGES, pageKeys, getPage, inputName, cleanText, defaultBody, withDefaults, readForm, changedFields, imageFields,
  ALT_MAX_LENGTH,
};
