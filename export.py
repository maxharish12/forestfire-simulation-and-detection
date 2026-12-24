from pathlib import Path
import sys,json,struct,base64,gzip
import numpy as np,pandas as pd,sklearn
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root/'fireline_ml_handoff'))
import ml_inference as ml
assert sklearn.__version__=='1.6.1'
m=ml.load_model(str(root/'fireline_ml_handoff/propagation_pipeline_v2.pkl'))
assert list(m.feature_names_in_)==ml.FEATURE_COLUMNS and list(m.classes_)==[0,1]
d=pd.read_csv(root/'fireline_ml_handoff/terrain_64x64.csv').drop_duplicates().sort_values(['row','col'])
assert len(d)==4096 and list(d.cell_id)==[f'C{i:04d}' for i in range(4096)]
assert (d.col*100==d.x_m).all() and (d.row*100==d.y_m).all()
a=d.elevation_m.values.reshape(64,64)
d['slope_deg']=np.degrees(np.arctan(np.hypot(*np.gradient(a,100)))).ravel().round(3)
vals=d[['elevation_m','slope_deg','fuel_density','moisture','vulnerability_index']].values
assert np.isfinite(vals).all()
(root/'backend/terrain.json').write_text(json.dumps(vals.tolist(),separators=(',',':')))
blob=bytearray()
roots=[]
branches=bytearray()
for t in m[-1].estimators_:
 tree=t.tree_
 roots.append(len(blob)//12)
 for j,k in enumerate(tree.feature):
  # Preserve class-weighted training mass for the path-dependent SHAP baseline.
  if k>=0:
   left=tree.weighted_n_node_samples[tree.children_left[j]]
   right_mass=tree.weighted_n_node_samples[tree.children_right[j]]
   branches.extend(struct.pack('<d', left / (left + right_mass)))
  right=tree.children_right[j]-j if k>=0 else 0
  blob.extend(struct.pack('<i d',right*8+int(k) if k>=0 else -1,tree.threshold[j] if k>=0 else tree.value[j,0,1]))
(root/'backend/trees.json').write_text(json.dumps([roots,base64.b64encode(blob).decode()]))
(root/'backend/branches.json').write_text(json.dumps(base64.b64encode(gzip.compress(branches,mtime=0)).decode()))
x=np.random.default_rng(42).uniform([0,0,-85,-12,100],[1,.5,85,12,141.42],(512,5)).tolist()+[[.55,.24,0,w,100] for w in [-10,0,10]]+[[.55,0,0,0,100],[None]*5]
y=ml.predict_cell_spread(m,pd.DataFrame(x,columns=ml.FEATURE_COLUMNS))
(root/'backend/check.json').write_text(json.dumps(list(zip(x,y))))
print(len(roots),len(blob)//12,y[-5:])
