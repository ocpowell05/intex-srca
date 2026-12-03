/**
 * FILE: controllers/about.controller.js — About SRCA
 *
 * FUNCTIONS: showAbout
 * VIEWS: views/public/about/index.ejs
 *
 * Copy comes from the SRCA company profile and the founders' bio supplied by SRCA.
 * TODO: move to published content (Page 6) so staff can edit it.
 */

// Mission program areas, each shown with a photo from SRCA.
const WORK = [
  {
    title: 'Education support',
    body: 'Tuition, uniforms and books for children and youth from nursery to Form 7, plus mentoring for students.',
    image: '/images/work-education.jpg',
    alt: 'Students in green school uniforms gathered outside their school with visitors',
  },
  {
    title: 'Safe homes',
    body: 'Repairs that turn shelters into safe, dignified homes for widows, the elderly and single parents.',
    image: '/images/work-housing.jpg',
    alt: 'A repaired home on stilts with a new blue wall, porch and water tank',
  },
  {
    title: 'Clean water',
    body: 'Water tanks, washing sinks and sanitation so families have safe water close to home.',
    image: '/images/work-water.jpg',
    alt: 'Children and adults standing in front of a large new rainwater tank',
  },
  {
    title: 'Local jobs',
    body: 'We hire local Church members to work on our projects, so the work provides both an income and a chance to serve.',
    image: '/images/work-jobs.jpg',
    alt: 'A local work crew in front of a new bathroom and water tank they built',
  },
];

const VALUES = [
  { name: 'Faith in action', body: 'Our faith in Jesus Christ moves us to serve others.' },
  { name: 'Compassion', body: 'We listen with empathy and act with respect.' },
  { name: 'Integrity', body: 'Honesty and accountability guide all decisions.' },
  { name: 'Self-reliance', body: 'We build capacity for families to sustain their own progress.' },
  { name: 'Family-centred support', body: 'Strong families are the foundation of strong communities.' },
];

// GET /about
function showAbout(req, res) {
  res.render('public/about/index', {
    title: 'About | Solomon Rise & Care Association',
    description: 'Meet the founders and team of Solomon Rise and Care Association, a charitable trust in Honiara helping Solomon Islands families with education, safe homes and clean water.',
    work: WORK,
    values: VALUES,
  });
}

module.exports = { showAbout };
