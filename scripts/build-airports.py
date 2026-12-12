"""Build compact airport data from OurAirports airports.csv (public domain)."""
import csv,json,sys
out={}
with open(sys.argv[1],encoding='utf-8',newline='') as source:
 for row in csv.DictReader(source):
  code=row['iata_code']
  if len(code)!=3 or not code.isalpha() or row['type']=='closed': continue
  try: lat,lon=float(row['latitude_deg']),float(row['longitude_deg'])
  except ValueError: continue
  out[code]={'code':code,'name':row['name'],'city':row['municipality'],'country':row['iso_country'],'lat':lat,'lon':lon}
with open('public/airports.json','w',encoding='utf-8') as f: json.dump(out,f,ensure_ascii=False,separators=(',',':'))
print(f'{len(out)} airports')
