"""Isolated synthetic-fixture research UI/API; runs alongside the frozen service code."""
import os
import sys
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'ml-service'))
import e5_server as matcher

app = FastAPI(title='CV–JD synthetic research demo')
FIXTURES = {
    'practical': 'Fictional profile. Data engineer with 4 years building SQL pipelines and Apache Airflow DAGs in production.',
    'learning': 'Fictional profile. Junior analyst with one year of Excel. Currently learning SQL and Airflow; no production experience.',
    'contradiction': 'Fictional profile. Sales specialist. I have never used SQL or Airflow in projects or employment.',
}
JD = {'title':'Data Engineer','requirements':'Must have SQL and Apache Airflow. Minimum 3 years of professional data engineering experience.',
      'skills':'SQL, Apache Airflow','experience':'3 years'}


def enabled():
    if os.getenv('CVJD_RESEARCH_DEMO_ENABLED') != 'true':
        raise HTTPException(503, 'Research demo disabled')


@app.get('/health')
def health():
    return {'service':'synthetic-research-demo','modelLoaded':matcher.MODEL is not None}


@app.get('/ready')
def ready():
    enabled()
    if matcher.MODEL is None: raise HTTPException(503,'Local model unavailable')
    return {'researchReady':True,'productionEligible':False}


@app.get('/research/matches/{fixture_id}')
def match(fixture_id: str):
    enabled()
    if fixture_id not in FIXTURES: raise HTTPException(404,'Unknown synthetic fixture')
    result = matcher.analyze(FIXTURES[fixture_id], JD)
    return {'mode':'SYNTHETIC_RESEARCH','hiringProbability':False,'result':result,
            'limitations':['Synthetic demonstration; weak-label validation only.','Production release remains blocked.']}


@app.get('/', response_class=HTMLResponse)
def index():
    enabled()
    return '''<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CV–JD Research</title>
<body style="font:16px system-ui;max-width:850px;margin:3rem auto;padding:1rem"><h1>CV–JD · Research demo</h1><p>Dữ liệu hư cấu. Điểm là chỉ số hỗ trợ nghiên cứu, không phải xác suất tuyển dụng.</p>
<label>Hồ sơ <select id="fixture"><option value="practical">Kinh nghiệm thực tế</option><option value="learning">Đang học</option><option value="contradiction">Phủ định</option></select></label>
<button id="run">Đánh giá</button><p id="state" role="status"></p><pre id="result" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>
<script>document.querySelector('#run').onclick=async()=>{let b=document.querySelector('#run');b.disabled=true;document.querySelector('#state').textContent='Đang đánh giá…';try{let r=await fetch('/research/matches/'+document.querySelector('#fixture').value);let x=await r.json();if(!r.ok)throw Error(x.detail||'Unavailable');document.querySelector('#result').textContent=JSON.stringify(x,null,2);document.querySelector('#state').textContent='Hoàn tất';}catch(e){document.querySelector('#state').textContent=e.message;}finally{b.disabled=false;}};</script></body></html>'''
