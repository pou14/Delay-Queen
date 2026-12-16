import {describe,it,expect} from 'vitest';
import {
  achievementDefinitions,
  achievementLevel,
  achievementValue,
  achievementTiers
} from '../src/achievement-levels';

describe('Achievement collection 2.0',()=>{
  it('contains 26 unique achievements and 130 levels',()=>{
    expect(achievementDefinitions).toHaveLength(26);
    expect(new Set(
      achievementDefinitions.map(a=>a.id)
    ).size).toBe(26);

    expect(achievementTiers).toHaveLength(5);

    for(const a of achievementDefinitions){
      expect(a.thresholds).toHaveLength(5);
      expect(a.thresholds.every(
        (t,i)=>t>0&&(i===0||t>a.thresholds[i-1])
      )).toBe(true);
    }
  });

  it('calculates every level at its exact boundary',()=>{
    for(const a of achievementDefinitions){
      expect(achievementLevel(a,0)).toBe(0);

      a.thresholds.forEach((target,index)=>{
        expect(
          achievementLevel(a,target)
        ).toBe(index+1);

        expect(
          achievementLevel(a,target-1)
        ).toBe(index);
      });
    }
  });

  it('uses the harder achievement requirements',()=>{
    const expected:Record<string,number[]>={
      'Delay Queen':[10,25,50,100,200],
      'Déjà Vu':[3,5,8,12,20],
      'Finally Lucky':[3,5,8,12,20],
      'It’s Not You, It’s the Airline':[5,10,20,35,50],
      'Frequent Flyer':[25,50,100,200,500],
      'Personal Best':[5,15,30,75,150]
    };

    for(const [id,thresholds] of Object.entries(expected)){
      expect(
        achievementDefinitions.find(a=>a.id===id)?.thresholds
      ).toEqual(thresholds);
    }
  });

  it('displays accumulated minutes as hours',()=>{
    const a=achievementDefinitions.find(
      a=>a.id==='ultimate-queen'
    )!;

    expect(achievementValue(a,600)).toBe('10');
    expect(achievementValue(a,90)).toBe('1.5');
  });

  it('does not include a birthday achievement',()=>{
    expect(
      achievementDefinitions.some(a=>a.name.includes('生日'))
    ).toBe(false);
  });
});
