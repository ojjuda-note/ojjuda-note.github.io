"""Create compact prompt vectors for additional subjects using TinyCLIP's text encoder."""
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
import sys
base,assets=map(Path,sys.argv[1:3])
groups=[
 ["a close photo of a plate of food at a cafe or restaurant","a coffee cup, slice of cake or a delicious plated dish on a table"],
 ["a close-up of flower petals and blossoms in a garden","a macro photograph of a single flower or a leaf"],
 ["architectural photography of a building facade, windows and vertical lines","a street photograph of an interesting building or architectural interior"],
 ["a landscape mirrored in perfectly still water","a puddle with reflections of houses on a wet street"],
 ["a wide scenic landscape of mountains or the ocean","an outdoor landscape with a blue sky and a distant horizon"],
 ["a city street photographed at night with neon lights and glowing street lamps","a night cityscape at blue hour with shop windows lighting the dark street"],
 ["a plain empty room or an ordinary object on a table","a close portrait photo of a person's face","a photograph of a person standing up, a human full body","an ordinary indoor scene","a sheet of text or a screenshot"]]
so=ort.SessionOptions();so.intra_op_num_threads=2
s=ort.InferenceSession(str(base/'text.onnx'),so)
t=Tokenizer.from_file(str(base/'tokenizer.json'));t.enable_padding(length=77,pad_id=49407,pad_token='<|endoftext|>');t.enable_truncation(max_length=77)
# Subjects describe what is served, independently of the viewpoint of the current photo.
food_shapes=[
 ["a pizza with toppings, a flat round pizza pie", "an open tart or a thin pancake with toppings", "a flat thin pizza, tart or crepe", "a bowl of smooth soup with colorful garnish"],
 ["a tall hamburger showing a beef patty and cheese between bread buns", "a sandwich with visible layers of filling", "a slice of layer cake, a stack of pancakes or a tall parfait"],
 ["a plated entree with vegetables and meat, a restaurant dinner", "a bowl of noodles, pasta or rice with toppings", "a cup of coffee or tea with a saucer"],
 ["a photograph of Korean jjigae, a hot pot of chunky soup, tofu and vegetables in broth", "kimchi stew or spicy soft tofu soup in a black stone bowl", "a casserole pot of simmering broth, meat and vegetables, Korean soybean paste stew"],
 ["a Korean barbecue grill of samgyeopsal, strips of grilled pork belly on a hot griddle", "a plate of sliced grilled pork belly, browned meat with bands of fat", "charred meat, browned steaks and pieces of barbecue pork or beef"],
 ["a sashimi platter of overlapping slices of raw fish, salmon or tuna, served with wasabi", "thin translucent slices of fresh raw white fish on ice", "sliced raw salmon with white marbling, Japanese sashimi or Korean hoe"],
 ["crispy golden fried chicken drumsticks, wings and thighs in a basket", "crunchy breaded fried chicken with a craggy golden crust", "a plate of deep fried battered food, tempura shrimp or a breaded pork cutlet"],
 ["a set meal on a tray with separate bowls of rice, soup, meat and side dishes", "a wide view of an entire Korean meal spread, a table full of little banchan plates", "a Japanese teishoku or thali, many dishes in separate bowls served as one meal"],
 ["a bowl of noodles, ramen or udon with strands of noodles clearly visible", "a plate of spaghetti or linguine with visible pasta strands", "stir fried noodles or cold soba with toppings"],
 ["a bowl of rice with toppings, bibimbap or donburi", "rice topped with vegetables, egg and meat in a Korean rice bowl", "fried rice or a colorful poke bowl with grains of rice"],
 ["fresh mixed leafy salad, cut vegetables and salad greens on one plate", "a colorful bowl of salad, mixed lettuce and fresh tomato", "a bowl of fruit salad or vegetables lightly tossed with dressing"],
 ["Korean stir-fried rice cakes in thick red gochujang sauce, tteokbokki", "a shallow plate of glazed stir-fry, meat and vegetables in a thick glossy sauce", "saucy spicy stir fried food served on a plate"]
]
def write_vectors(groups, name):
 rows=[]
 for group in groups:
  x=t.encode_batch(group)
  v=s.run(None,{'input_ids':np.array([i.ids for i in x],np.int64),'attention_mask':np.array([i.attention_mask for i in x],np.int64)})[0]
  row=(v/np.linalg.norm(v,axis=1,keepdims=True)).mean(axis=0)
  rows.append(row/np.linalg.norm(row))
 np.asarray(rows,dtype='<f4').tofile(assets/name)

write_vectors(groups, 'subjects.bin')
write_vectors(food_shapes, 'food_angles.bin')
holiday_scenes = [
 ["a portrait of a person beside a Christmas tree covered in glowing fairy lights at night",
  "a decorated Christmas tree with twinkling colored light bulbs and hanging ornaments in the dark",
  "a photograph of people posing by a sparkling illuminated Christmas tree at night"],
 ["ordinary neon signs, car headlights and street lamps along a city road at night",
  "a street portrait at night with illuminated shop signs and windows in the background"],
 ["a person in a room under regular indoor lighting, a lamp in the background",
  "a candlelit meal on a table in a restaurant", "a leafy tree without decorations in a park"]]
write_vectors(holiday_scenes, 'holiday.bin')

# Keep this order aligned with SubjectStyle.java, followed by background-only examples.
subject_styles = [
 ["an urban cityscape photograph of a skyline of buildings", "a city street lined with buildings and office towers", "an architectural exterior photograph of buildings in a town"],
 ["an alpine landscape of mountain peaks and distant layered ridgelines", "a panoramic view of snowy mountains and rocky summits", "rolling mountain ridges seen from a hiking trail"],
 ["a seascape with an ocean horizon, waves and a sandy beach", "waves on a rocky coast with open sea beyond", "a wide photograph of the ocean meeting the sky"],
 ["an open meadow with tall grass and distant trees", "golden farm fields in a rural landscape under a wide sky", "a grassy plain with a field path, countryside pasture"],
 ["a woodland of tall trees, leaves and sunlit trunks", "a tree canopy, branches and trees in a forest", "a single beautiful tree as the subject in a park"],
 ["a broad river winding through its banks", "a riverside landscape with reflections along the opposite bank", "a wide calm river flowing past trees and bridges"],
 ["a small rocky woodland creek flowing over pebbles", "a shallow stream with white water and mossy rocks", "a mountain brook bubbling over stones"],
 ["a product photo of a leather handbag showing its handles", "a backpack or rucksack photographed on its own", "a canvas tote bag, purse or shoulder bag displayed as a product"],
 ["a studio product photograph of a single everyday item against a plain backdrop", "a product shot of shoes, a camera or a small speaker", "a ceramic vase, cosmetic bottle or small household item photographed on a table"],
 ["an overhead flat lay of stationery, a notebook and accessories neatly arranged", "flat lay product photography of several small objects on a clean desk"],
 ["a macro product photograph of polished jewelry on a display surface", "a close product shot of a wristwatch or shiny metal ring", "a reflective glass perfume bottle photographed in the studio"],
 ["an empty room interior, plain wall, blurry floor or blank ceiling", "a sheet of text, a computer screenshot or a television screen"],
 ["a closeup of food on a plate, lunch or coffee at a cafe", "a portrait of a person or group of people posing"],
 ["a close-up photograph of a flower blossom or a pet cat or dog"]
]
write_vectors(subject_styles, 'subject_styles.bin')

# Compare the full scene and the candidate head only when a toy is strongly indicated.
write_vectors([
 ["a portrait of a real person","a close up photograph of a person's face","a selfie of a woman or a man looking at the camera"],
 ["a photo of a person standing, sitting or walking","a full length photograph of people seen from the back or side","a candid photograph of people in everyday life"],
 ["a photograph of a stuffed animal","a plush toy with a sewn face, a soft toy sitting on a surface","a photograph of a teddy bear or a toy rabbit"],
 ["a toy figurine, doll, or action figure","a plastic toy character or doll with a molded face","a photograph of a toy figure on display"],
], 'person_toy.bin')
