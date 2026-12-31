// Editorial choices, ordered by use case. Prices and requirements come from the register.
/** @type {Array<[string,string,string,Array<[string,string,string]>]>} */
const groups = [
  ['uneed','Uneed','Try Product Hunt for a scheduled launch, Digivated for same-day publication or IndieVoice for a reviewed listing.',[
    ['product-hunt','Pick a date','Use a scheduled launch when you have a demo and can be around to answer questions.'],
    ['digivated','Choose your timing','Check the free calendar first. Eligible makers can skip the queue for $1.'],
    ['indievoice','Allow a week','A review window gives you time to prepare a second announcement.']]],
  ['fazier','Fazier','Choose a route based on what you can add to your homepage and how soon you need a listing.',[
    ['digivated','Keep your homepage as it is','Joining the free queue requires no badge. Check the date before committing.'],
    ['findly-tools','Add a badge','A useful option when you can edit your site and have time for review.'],
    ['launchy','Join a weekly batch','Group your announcement with a weekly release if the exact day is flexible.']]],
  ['devhunt','DevHunt','A developer product can fit a technical launch, a broader product demo or a specialist AI directory.',[
    ['product-hunt','Reach general users','Show the result first. A short recording can explain a developer tool without a local installation.'],
    ['aifinder','List an AI tool','Use this route for a working AI product with a public demo.'],
    ['uneed','Plan a second launch','Join the queue while you collect feedback from developers.']]],
  ['peerpush','PeerPush','Compare a scheduled launch, a technical demo and a submission that goes through review.',[
    ['product-hunt','Coordinate an announcement','Check available dates before inviting your early users.'],
    ['devhunt','Reach developers','Choose this if the people installing the product are also the buyers.'],
    ['launching-next','Send a short pitch','A review queue works for an evergreen product with no fixed announcement date.']]],
  ['findly-tools','Findly.tools','Decide whether you want a launch date, a long-term profile or a specialist listing.',[
    ['digivated','Check the date before signup','Use the queue tracker to see whether a free launch meets your deadline.'],
    ['devhunt','List a developer product','Consider the permanent listing if developers are your main audience.'],
    ['ai-tool-board','Submit an AI product','Use the official product URL so reviewers can reach the tool directly.']]],
];
export const comparisons = groups.map(([slug,name,intro,options])=>({slug,name,intro,options,path:'/alternatives/'+slug}));
