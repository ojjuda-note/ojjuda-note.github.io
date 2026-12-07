"""Extract the TinyCLIP image encoder and precompute scene text embeddings."""
import json, sys
from pathlib import Path
import numpy as np
import onnx
import onnxruntime as ort
from tokenizers import Tokenizer
base, assets = map(Path,sys.argv[1:3])
prompts = [
 ["a head and shoulders portrait, close up of a person's face","a simple candid headshot of a person"],
 ["a side profile of a person sitting by a bright cafe window","a person looking out of a window, side lit by daylight"],
 ["a full length photograph of a standing person outdoors","a photo showing a standing person from head to shoes"],
 ["a symmetrical avenue of trees forming a tunnel over a walking path","a person in the middle of a tree lined walkway"],
 ["a straight on full length fashion photograph showing an entire outfit","a full body outfit photo shot level from the waist"],
 ["a portrait from above of a person looking up towards the camera","a high angle portrait looking down at someone"],
 ["a candid side view of a person walking along the street","a pedestrian mid-stride crossing the frame"],
 ["a rear view of a person looking back over one shoulder at the camera","a person turning their head back while walking away"],
 ["a seated person with their knees bent on a bench or a chair","a relaxed full body seated portrait"],
 ["an outdoor portrait partially framed by out of focus leaves in the foreground","close foreground foliage framing the face of a person"],
 ["a full length portrait inside the frame of a doorway","a person standing in an open door surrounded by the door frame"],
 ["a portrait on a staircase with diagonal railings and steps","a person on stairs beside a sloping handrail"],
 ["a wide landscape photo with a tiny distant person","a small figure surrounded by a large expanse of beach, sky or mountains"],
 ["a close portrait with a hand next to the face or holding a cup","a portrait of someone resting their chin in their hand"],
 ["a dark silhouette of a person against an orange sunset sky","a backlit figure in front of the setting sun"],
 ["a face and its matching reflection side by side in a glass window","a reflected portrait of the same person in glass"],
 ["an empty room without people","an ordinary object on a table","a landscape without people","a crowd of many people together"]
]
def extract(ins,outs,path):
 onnx.utils.extract_model(str(base/'clip.onnx'),str(path),ins,outs,check_model=False,infer_shapes=False)
extract(['pixel_values'],['image_embeds'],assets/'scene.onnx')
extract(['input_ids','attention_mask'],['text_embeds'],base/'text.onnx')
so=ort.SessionOptions();so.intra_op_num_threads=2
session=ort.InferenceSession(str(base/'text.onnx'),so)
tok=Tokenizer.from_file(str(base/'tokenizer.json'))
tok.enable_truncation(max_length=77)
tok.enable_padding(length=77,pad_id=49407,pad_token='<|endoftext|>')
out=[]
for row in prompts:
 batch=tok.encode_batch(row)
 a=np.array([x.ids for x in batch],np.int64);m=np.array([x.attention_mask for x in batch],np.int64)
 v=session.run(None,{'input_ids':a,'attention_mask':m})[0]
 y=(v/np.linalg.norm(v,axis=1,keepdims=True)).mean(axis=0)
 out.append(y/np.linalg.norm(y))
np.asarray(out,dtype='<f4').tofile(assets/'prompts.bin')
