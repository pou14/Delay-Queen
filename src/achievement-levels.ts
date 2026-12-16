export const achievementTiers = [
  {name:'青銅', icon:'🥉', color:'#ae7958', background:'#f8e9df'},
  {name:'白銀', icon:'🥈', color:'#8595aa', background:'#edf1f7'},
  {name:'黃金', icon:'🥇', color:'#bc9844', background:'#fff5d9'},
  {name:'鑽石', icon:'💎', color:'#7799c3', background:'#e9f5ff'},
  {name:'女王', icon:'👑', color:'#b66ba4', background:'#f8e5f4'},
] as const;

export type AchievementDefinition = {
  id:string;
  name:string;
  icon:string;
  description:string;
  thresholds:readonly number[];
  unit:string;
  divisor?:number;
  legacy?:number;
};

export const achievementDefinitions:AchievementDefinition[] = [
  {
    id:'Delay Queen',name:'延誤女王',icon:'👑',
    description:'累積出發延誤超過30分鐘的航班',
    thresholds:[10,25,50,100,200],unit:'次',legacy:10
  },
  {
    id:'Vacation Cancelled',name:'假期取消',icon:'💀',
    description:'遇到航班取消',
    thresholds:[1,3,5,10,20],unit:'次',legacy:1
  },
  {
    id:'Déjà Vu',name:'似曾相識',icon:'🔁',
    description:'連續航班出發延誤超過30分鐘',
    thresholds:[3,5,8,12,20],unit:'班',legacy:3
  },
  {
    id:'Finally Lucky',name:'終於準時',icon:'🍀',
    description:'連續完成沒有超過30分鐘延誤的航班',
    thresholds:[3,5,8,12,20],unit:'班',legacy:3
  },
  {
    id:'Walking Might Be Faster',name:'走路比較快',icon:'🐌',
    description:'最長單次出發延誤',
    thresholds:[300,360,480,600,720],
    unit:'小時',divisor:60,legacy:300
  },
  {
    id:'Airport Roulette',name:'機場輪盤',icon:'🎰',
    description:'在不同機場遇到超過30分鐘的出發延誤',
    thresholds:[2,5,10,15,25],unit:'座',legacy:5
  },
  {
    id:'It’s Not You, It’s the Airline',
    name:'又是你',icon:'🙄',
    description:'同一家航空公司出發延誤超過30分鐘',
    thresholds:[5,10,20,35,50],unit:'次',legacy:5
  },
  {
    id:'Frequent Flyer',name:'常客旅人',icon:'✈️',
    description:'累積完成航班',
    thresholds:[25,50,100,200,500],unit:'班',legacy:25
  },
  {
    id:'Personal Best',name:'個人最佳',icon:'🥇',
    description:'完成沒有超過30分鐘延誤的航班',
    thresholds:[5,15,30,75,150],unit:'班',legacy:1
  },
  {
    id:'airport-home',name:'四海為家',icon:'🏘️',
    description:'各累積至少10小時出發延誤的機場',
    thresholds:[1,2,3,5,10],unit:'座'
  },
  {
    id:'mercury-month',name:'水逆月',icon:'🌚',
    description:'已結束月份的抵累機率超過70%',
    thresholds:[1,2,3,6,12],unit:'個月'
  },
  {
    id:'lucky-goddess',name:'幸運女神',icon:'🍀',
    description:'已結束月份的準時率達到100%',
    thresholds:[1,2,3,6,12],unit:'個月'
  },
  {
    id:'bubble-tea',name:'珍奶都喝完了',icon:'🧋',
    description:'單次出發延誤至少1小時',
    thresholds:[1,3,5,10,20],unit:'次'
  },
  {
    id:'two-movies',name:'電影看完兩部了',icon:'🍿',
    description:'單次出發延誤至少4小時',
    thresholds:[1,2,3,5,10],unit:'次'
  },
  {
    id:'airport-hotel',name:'免費機場住宿',icon:'🏨',
    description:'單次出發延誤至少12小時',
    thresholds:[1,2,3,5,10],unit:'次'
  },
  {
    id:'world-tour',name:'全球抵累巡迴',icon:'🌏',
    description:'在不同國家遇到出發延誤',
    thresholds:[5,10,15,20,30],unit:'國'
  },
  {
    id:'roller-coaster',name:'心情雲霄飛車',icon:'🎢',
    description:'連續航班交替準時及延誤',
    thresholds:[3,5,7,9,15],unit:'班'
  },
  {
    id:'ultimate-queen',name:'抵累Queen本尊',icon:'👑',
    description:'累積浪費人生的極致境界',
    thresholds:[10080,14400,21600,30000,60000],
    unit:'小時',divisor:60
  },

  {
    id:'delay-magnet',name:'抵累磁鐵',icon:'🧲',
    description:'在不同航空公司遇到出發抵累',
    thresholds:[2,3,5,8,12],unit:'家'
  },
  {
    id:'almost-on-time',name:'差一點就準時',icon:'🤏',
    description:'出發抵累15至29分鐘的航班',
    thresholds:[1,5,10,25,50],unit:'次'
  },
  {
    id:'globe-trotter',name:'地球走透透',icon:'🌎',
    description:'累積完成航班的估算飛行距離',
    thresholds:[10000,50000,100000,250000,500000],
    unit:'萬公里',divisor:10000
  },
  {
    id:'round-trip-jackpot',name:'來回都中獎',icon:'🪃',
    description:'雙向皆曾抵累的機場組合',
    thresholds:[1,2,3,5,10],unit:'組'
  },
  {
    id:'schrodinger-flight',name:'薛丁格的航班',icon:'🎲',
    description:'曾準時也曾抵累的不同航班編號',
    thresholds:[1,2,3,5,10],unit:'組'
  },
  {
    id:'unlucky-weekdays',name:'今天不宜出門',icon:'📅',
    description:'在不同星期幾遇到抵累',
    thresholds:[2,3,4,5,7],unit:'天'
  },
  {
    id:'double-trouble',name:'我就知道',icon:'🤡',
    description:'同一天至少兩班航班抵累',
    thresholds:[1,2,3,5,10],unit:'天'
  },
  {
    id:'weekend-delay',name:'假日也不放過我',icon:'🎉',
    description:'星期六或星期日遇到抵累',
    thresholds:[1,5,10,20,50],unit:'次'
  },
];


export function achievementLevel(
  definition:AchievementDefinition,
  progress:number
):number {
  return definition.thresholds.filter(t=>progress>=t).length;
}

export function achievementValue(
  definition:AchievementDefinition,
  value:number
):string {
  return Number(
    (value/(definition.divisor??1)).toFixed(1)
  ).toLocaleString();
}
