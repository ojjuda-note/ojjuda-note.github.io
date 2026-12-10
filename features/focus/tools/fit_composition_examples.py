"""Fit 16 composition prototypes from the illustrated four-by-four reference sheet.

Usage: python fit_composition_examples.py reference-sheet.jpg output.tsv
Only pooled luminance and edge measurements are exported.
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

COLUMNS = [(195, 339), (529, 671), (862, 1005), (1195, 1337)]
ROWS = [(74, 357), (440, 722), (807, 1089), (1176, 1454)]
COLS, ROWS_N, STEP = 5, 6, 6
W, H = COLS*STEP, ROWS_N*STEP

def describe(img):
    rgb=np.asarray(img.convert('RGB'),dtype='int32')
    gy=((np.arange(H)+.5)*img.height/H).astype(int)
    gx=((np.arange(W)+.5)*img.width/W).astype(int)
    pixels=rgb[gy[:,None],gx]
    y=(54*pixels[:,:,0]+183*pixels[:,:,1]+19*pixels[:,:,2]+128)//256
    scale=max(12.,float(np.std(y))); mean=float(np.mean(y))
    dx=y[:,np.minimum(np.arange(W)+1,W-1)]-y[:,np.maximum(np.arange(W)-1,0)]
    dy=y[np.minimum(np.arange(H)+1,H-1),:]-y[np.maximum(np.arange(H)-1,0),:]
    values=[]
    for row in range(ROWS_N):
        for col in range(COLS):
            cell=np.s_[row*STEP:(row+1)*STEP,col*STEP:(col+1)*STEP]
            x=dx[cell]; z=dy[cell]
            # Mean, vertical edges, horizontal edges, and diagonal direction.
            values.extend([np.clip((np.mean(y[cell])-mean)/scale,-2,2),
                           min(2,np.mean(abs(x))/scale),min(2,np.mean(abs(z))/scale),
                           np.clip(np.mean(abs(x+z)-abs(x-z))/(2*scale),-1,1)])
    return values

SOLO_COLUMNS=[(195,335),(526,666),(857,997),(1188,1328)]
SOLO_ROWS=[(66,347),(431,711),(795,1076),(1160,1440)]

def fit(source, output):
    with Image.open(source) as sheet:
        if sheet.size==(1379,1536):
            columns,rows,header=COLUMNS,ROWS,'couple-composition-v1'
        elif sheet.size==(1370,1536):
            columns,rows,header=SOLO_COLUMNS,SOLO_ROWS,'solo-composition-v1'
        else:
            raise ValueError('Expected one of the two original four-by-four reference sheets')
        lines=[header]
        for i in range(16):
            x1,x2=columns[i%4]; y1,y2=rows[i//4]
            crop=sheet.crop((x1,y1,x2,y2))
            # Cover small framing differences without storing image pixels or face embeddings.
            for trim in (0,.035,.07):
                x=round(crop.width*trim); y=round(crop.height*trim)
                sample=crop.crop((x,y,crop.width-x,crop.height-y))
                values=describe(sample)
                fields=[str(i)]+[f'{v:.5f}' for v in values]
                lines.append('\t'.join(fields))
        Path(output).write_text('\n'.join(lines)+'\n',encoding='utf-8')
if __name__=='__main__':
    fit(*sys.argv[1:])
