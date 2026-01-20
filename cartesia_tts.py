import json
from cartesia import Cartesia
import os
from pydub import AudioSegment
import sys

scenes = {
  "part": "Part 0 - Why Accounting Rules Exist",
  "scenes": [
    {
      "start_time": "00:00",
      "end_time": "00:12",
      "voiceover": "Accounting Concepts aur Rules samajhne se pehle, ek basic sawaal ka jawab dete hain.",
      "drawing": "Write title: 'Why Accounting Rules Exist?' Draw a simple underline.",
      "explanation_goal": "Set curiosity and context"
    },
    {
      "start_time": "00:12",
      "end_time": "00:30",
      "voiceover": "Socho tumhara ek chhota sa business hai. Saal ke end par tum jaan-na chahte ho ki profit kitna hua.",
      "drawing": "Draw a small shop with label 'My Business'. Draw owner standing next to it.",
      "explanation_goal": "Relatable starting point"
    },
    {
      "start_time": "00:30",
      "end_time": "00:50",
      "voiceover": "Tum apne business ke saare records paanch alag-alag accountants ko de dete ho.",
      "drawing": "Draw five stick-figure accountants holding files.",
      "explanation_goal": "Introduce multiple viewpoints"
    },
    {
      "start_time": "00:50",
      "end_time": "01:15",
      "voiceover": "Kuch din baad, har accountant tumhe alag-alag profit bata deta hai. Kisi ka profit zyada, kisi ka kam.",
      "drawing": "Each accountant shows a different profit number on paper.",
      "explanation_goal": "Highlight inconsistency"
    },
    {
      "start_time": "01:15",
      "end_time": "01:35",
      "voiceover": "Ab tum confuse ho jaate ho. Kis par bharosa karein? Kaunsa number sahi hai?",
      "drawing": "Draw owner scratching head with question marks.",
      "explanation_goal": "Emotionally justify need for rules"
    },
    {
      "start_time": "01:35",
      "end_time": "01:55",
      "voiceover": "Agar har accountant apna rule follow kare, toh accounting par trust hi khatam ho jaayega.",
      "drawing": "Draw broken scale or cracked trust symbol.",
      "explanation_goal": "Show consequence of no standards"
    },
    {
      "start_time": "01:55",
      "end_time": "02:20",
      "voiceover": "Is problem ko solve karne ke liye accounting mein common rules banaye gaye, jinko sab follow karte hain.",
      "drawing": "Draw a big rulebook titled 'Common Accounting Rules'.",
      "explanation_goal": "Introduce standardization"
    },
    {
      "start_time": "02:20",
      "end_time": "02:45",
      "voiceover": "Accounting ko tum ek language ki tarah samajh sakte ho. Jaise English ek common language hai, waise accounting numbers ki language hai.",
      "drawing": "Split board: Left people talking, right numbers talking.",
      "explanation_goal": "Strong analogy"
    },
    {
      "start_time": "02:45",
      "end_time": "03:05",
      "voiceover": "Is language ko owners, investors, banks aur government padhte hain taaki decision le sakein.",
      "drawing": "Draw icons: owner, investor, bank, government.",
      "explanation_goal": "Identify users"
    },
    {
      "start_time": "03:05",
      "end_time": "03:25",
      "voiceover": "Isliye zaroori hai ki accounting ki language sabke liye same ho.",
      "drawing": "All icons reading the same report.",
      "explanation_goal": "Reinforce standardization"
    }
  ]
}

folder_path = sys.argv[1]

script = json.load(open(f"{folder_path}/script.json"))

client = Cartesia(api_key="sk_car_y6SgM675GS7aFmW3CuCzkG")

def generate_tts_audio(text: str, output_path: str) -> float:
    chunk_iter = client.tts.bytes(
        model_id="sonic-3",
        transcript=text,
        voice={
                "mode": "id",
                "id": "a0a74c5a-032d-4eb9-bc2b-25e7ba32c91e",
        },
        output_format={
                "container": "wav",
                "sample_rate": 44100,
                "encoding": "pcm_f32le",
        },
    )

    with open(output_path, "wb") as f:
        for chunk in chunk_iter:
            f.write(chunk)

    
    audio = AudioSegment.from_file(output_path)
    duration = len(audio) / 1000  # pydub returns duration in milliseconds
    return duration

output = {
  "topic": script["topic"],
  "parts": []
}

for part_idx, part in enumerate(script["parts"]):
  last_endtime = 0
  part_output = {
    "part": part["part"],
    "scenes": []
  }

  for idx, scene in enumerate(part["scenes"]):
    dir_path = f"{folder_path}/part-{part_idx+1}"
    file_path = f"{dir_path}/scene-{idx+1}.wav"
    if not os.path.exists(dir_path):
      os.makedirs(dir_path)
    
    duration = generate_tts_audio(scene["voiceover"], file_path)
    print(f"Generated audio for scene {idx+1} of part {part_idx+1} in {duration} seconds")
    scene["start_time"] = last_endtime
    scene["end_time"] = last_endtime + duration + 1 # 0.1 second buffer
    last_endtime = scene["end_time"]
    part_output["scenes"].append(scene)
  
  output["parts"].append(part_output)

with open(f"{folder_path}/output.json", "w") as f:
  json.dump(output, f, indent=4, ensure_ascii=False)