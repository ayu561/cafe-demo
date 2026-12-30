export const fonts={
  Georgia:'Georgia,serif', Classic:'"Times New Roman",Times,serif',
  Book:'Palatino,"Palatino Linotype","Book Antiqua",serif',
  System:'system-ui,sans-serif', Modern:'"Segoe UI",Arial,sans-serif',
  Arial:'Arial,Helvetica,sans-serif', Rounded:'"Trebuchet MS",Verdana,sans-serif',
  Mono:'"Courier New",monospace'
};
export const sections={
  hero:'Welcome & photo',featured:'Featured dishes',visit:'Visit invitation',
  menu:'Full menu',story:'Our story',contact:'Contact details',
  note:'Announcement',spotlight:'Spotlight'
};
export const layouts={'/':['hero','featured','visit'],'/menu':['menu'],'/about':['story'],'/contact':['contact']};
export const colors = {
  green:'Primary', gold:'Accent', cream:'Background', paper:'Cards', dark:'Text'
};
export const palettes = {
  'Garden': ['#254837','#b97243','#f7f3eb','#fffdf8','#25382e'],
  'Espresso': ['#513327','#aa5834','#f7ece1','#fffaf4','#362620'],
  'Seaside': ['#164969','#147c81','#edf6f7','#ffffff','#142f45'],
  'Rose': ['#792c48','#ad534b','#fcf0ef','#fffbfa','#442332'],
  'Orchard': ['#535b23','#a35421','#f7f6e6','#fffef8','#333a22'],
  'Midnight': ['#a5dfcf','#ffbc79','#141d29','#202e40','#f1f5fa']
};
export const fields = {
  Extras:{noteTitle:'Announcement heading',noteText:'Announcement',spotTitle:'Spotlight heading',spotText:'Spotlight'},
  Brand: {name:'Café name', signature:'Brand subtitle'},
  Home: {intro:'Opening line',headline:'Headline',headlineEmphasis:'Second line',
    description:'Introduction',menuButton:'Menu button',photoTitle:'Photo caption',
    photoNote:'Caption detail',favorites:'Featured section',visitTitle:'Visit invitation'},
  Menu: {menuTitle:'Menu heading',menuNote:'Menu introduction'},
  Story: {storyTitle:'Story heading',story:'Our story'},
  Contact: {contactTitle:'Contact heading',contactNote:'Contact introduction',
    address:'Address',hours:'Opening hours',phone:'Phone',email:'Email'}
};
export const pagePaths={Home:'/',Menu:'/menu',Story:'/about',Contact:'/contact'};
export function designDefaults(config){
  return {
    signature:'COFFEE · KITCHEN',intro:'YOUR NEIGHBOURHOOD CAFÉ',menuButton:'Explore menu',
    headline:config.tagline,headlineEmphasis:'',photoTitle:'Freshly brewed',photoNote:'Every single day.',
    favorites:'',visitTitle:'Your seat is waiting.',menuTitle:'Made with care.',
    menuNote:'Find your next favourite, from the first sip to the last bite.',
    storyTitle:'A little good in every day.',
    story:'From the espresso we dial in each morning to the dishes we bring to your table, we believe little details make a big difference. Take your time, settle in and make yourself at home.',
    contactTitle:'Come, stay a while.',contactNote:"We're always happy to see you.",
    logo:'', layouts,headingFont:'Georgia',bodyFont:'Modern',
    noteTitle:'This week at the café',noteText:'Ask us about the seasonal special.',spotTitle:'Coffee club',spotText:'Join us for a weekend tasting.',
    theme:Object.fromEntries(Object.keys(colors).map((key,i)=>[key,palettes.Garden[i]])), ...config
  };
}

export function applyTheme({theme,headingFont,bodyFont}){
  const root=document.documentElement;
  root.style.setProperty("--serif",fonts[headingFont]);
  root.style.setProperty("--sans",fonts[bodyFont]);
  for(const key of Object.keys(colors))root.style.setProperty('--'+key,theme[key]);
  const rgb=theme.green.slice(1).match(/../g).map(hex=>parseInt(hex,16));
  const light=rgb[0]*0.299+rgb[1]*0.587+rgb[2]*0.114>150;
  root.style.setProperty('--contrast',light?'#111b22':'#ffffff');
  document.querySelector('meta[name="theme-color"]').content=theme.green;
}
