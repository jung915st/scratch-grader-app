"""
Analyze a Scratch .sb3 file and return structured analysis dict.
.sb3 files are ZIP archives containing project.json with all project metadata.
"""
import json
import zipfile
import os
from collections import Counter


def categorize_opcode(opcode: str) -> str:
    """Categorize a Scratch block opcode into functional groups."""
    categories = {
        "motion": ["motion_"],
        "looks": ["looks_"],
        "sound": ["sound_"],
        "event": ["event_"],
        "control": ["control_"],
        "sensing": ["sensing_"],
        "operator": ["operator_"],
        "data": ["data_"],
        "procedures": ["procedures_"],
        "argument": ["argument_"],
        "pen": ["pen_"],
        "music": ["music_"],
        "videoSensing": ["videoSensing_"],
        "text2speech": ["text2speech_"],
        "translate": ["translate_"],
    }
    for cat, prefixes in categories.items():
        for prefix in prefixes:
            if opcode.startswith(prefix):
                return cat
    return "other"


def analyze_blocks(blocks: dict) -> dict:
    """Analyze blocks dictionary from a target."""
    if not isinstance(blocks, dict):
        return {
            "total": 0, "top_level": 0, "categories": {},
            "scripts": [], "hat_blocks": [], "custom_blocks": 0,
            "unique_opcodes": 0, "opcodes_used": [],
        }

    total = 0
    top_level = 0
    category_counter = Counter()
    scripts = []
    hat_blocks = []
    custom_blocks = []
    opcodes_used = set()

    for block_id, block in blocks.items():
        if not isinstance(block, dict) or "opcode" not in block:
            continue

        total += 1
        opcode = block["opcode"]
        opcodes_used.add(opcode)
        cat = categorize_opcode(opcode)
        category_counter[cat] += 1

        is_top = block.get("topLevel", False)
        if is_top:
            top_level += 1

        if opcode.startswith("event_") or opcode.startswith("control_start") or opcode == "procedures_definition":
            hat_blocks.append(opcode)

        if opcode == "procedures_definition":
            custom_blocks.append(block_id)

        if is_top and opcode != "procedures_prototype":
            child_count = 0
            next_id = block.get("next")
            visited = set()
            while next_id and next_id in blocks and next_id not in visited:
                visited.add(next_id)
                child_count += 1
                next_block = blocks[next_id]
                if isinstance(next_block, dict):
                    next_id = next_block.get("next")
                else:
                    break
            scripts.append({"hat": opcode, "block_count": child_count + 1})

    return {
        "total": total,
        "top_level": top_level,
        "categories": dict(category_counter.most_common()),
        "scripts": scripts,
        "hat_blocks": hat_blocks,
        "custom_blocks": len(custom_blocks),
        "unique_opcodes": len(opcodes_used),
        "opcodes_used": sorted(list(opcodes_used)),
    }


def analyze_sb3(filepath: str) -> dict:
    """Main analysis function. Returns a dict with all analysis results."""
    result = {
        "file": os.path.basename(filepath),
        "file_id": os.path.splitext(os.path.basename(filepath))[0],
        "valid": False,
        "error": None,
    }

    if not os.path.exists(filepath):
        result["error"] = f"File not found: {filepath}"
        return result

    try:
        with zipfile.ZipFile(filepath, "r") as zf:
            namelist = zf.namelist()
            if "project.json" not in namelist:
                result["error"] = "No project.json found in .sb3 archive"
                return result
            with zf.open("project.json") as pf:
                project = json.load(pf)
    except zipfile.BadZipFile:
        result["error"] = "Invalid ZIP/.sb3 file"
        return result
    except json.JSONDecodeError:
        result["error"] = "Invalid project.json"
        return result

    result["valid"] = True

    targets = project.get("targets", [])
    stage = None
    sprites = []
    for t in targets:
        if t.get("isStage", False):
            stage = t
        else:
            sprites.append(t)

    # Stage analysis
    if stage:
        result["stage"] = {
            "backgrounds": len(stage.get("costumes", [])),
            "sounds": len(stage.get("sounds", [])),
            "variables": {k: v[0] if isinstance(v, list) else v for k, v in stage.get("variables", {}).items()},
            "lists": {k: v[0] if isinstance(v, list) else v for k, v in stage.get("lists", {}).items()},
            "broadcasts": list(stage.get("broadcasts", {}).values()),
            "blocks_analysis": analyze_blocks(stage.get("blocks", {})),
        }
    else:
        result["stage"] = None

    # Sprites analysis
    result["sprites"] = []
    for sp in sprites:
        sprite_info = {
            "name": sp.get("name", "Unknown"),
            "costumes": len(sp.get("costumes", [])),
            "costume_names": [c.get("name", "") for c in sp.get("costumes", [])],
            "sounds": len(sp.get("sounds", [])),
            "sound_names": [s.get("name", "") for s in sp.get("sounds", [])],
            "visible": sp.get("visible", True),
            "position": {"x": sp.get("x", 0), "y": sp.get("y", 0)},
            "size": sp.get("size", 100),
            "blocks_analysis": analyze_blocks(sp.get("blocks", {})),
        }
        result["sprites"].append(sprite_info)

    # Global summary
    all_blocks = (result["stage"]["blocks_analysis"] if result["stage"]
                  else {"total": 0, "categories": {}, "scripts": [], "custom_blocks": 0, "unique_opcodes": 0, "opcodes_used": []})
    total_blocks = all_blocks["total"]
    total_scripts = len(all_blocks.get("scripts", []))
    all_categories = Counter(all_blocks.get("categories", {}))
    all_opcodes = set(all_blocks.get("opcodes_used", []))

    for sp in result["sprites"]:
        ba = sp["blocks_analysis"]
        total_blocks += ba["total"]
        total_scripts += len(ba.get("scripts", []))
        for cat, cnt in ba.get("categories", {}).items():
            all_categories[cat] += cnt
        all_opcodes.update(ba.get("opcodes_used", []))

    all_variables = {}
    all_lists = {}
    if result["stage"]:
        all_variables.update(result["stage"].get("variables", {}))
        all_lists.update(result["stage"].get("lists", {}))

    extensions = project.get("extensions", [])

    features = {
        "has_timer": any(op.startswith("sensing_timer") for op in all_opcodes),
        "has_clone": any("clone" in op for op in all_opcodes),
        "has_broadcast": any("broadcast" in op for op in all_opcodes),
        "has_custom_blocks": any(op == "procedures_definition" for op in all_opcodes),
        "has_variables": len(all_variables) > 0,
        "has_lists": len(all_lists) > 0,
        "has_key_press": any("sensing_keypressed" in op or "event_whenkeypressed" in op for op in all_opcodes),
        "has_mouse": any("sensing_mouse" in op for op in all_opcodes),
        "has_touching": any("sensing_touching" in op for op in all_opcodes),
        "has_random": any("operator_random" in op for op in all_opcodes),
        "has_costume_switch": any("looks_switchcostumeto" in op or "looks_nextcostume" in op for op in all_opcodes),
        "has_backdrop_switch": any("looks_switchbackdropto" in op or "looks_nextbackdrop" in op for op in all_opcodes),
        "has_sound_play": any("sound_play" in op for op in all_opcodes),
        "has_effects": any("looks_seteffectto" in op or "looks_changeeffectby" in op for op in all_opcodes),
        "has_forever_loop": any("control_forever" in op for op in all_opcodes),
        "has_repeat": any("control_repeat" in op or "control_repeat_until" in op for op in all_opcodes),
        "has_if_else": any("control_if_else" in op for op in all_opcodes),
        "has_if": any("control_if" in op for op in all_opcodes),
    }

    result["summary"] = {
        "total_blocks": total_blocks,
        "total_scripts": total_scripts,
        "total_sprites": len(sprites),
        "total_costumes": sum(sp["costumes"] for sp in result["sprites"]) + (result["stage"]["backgrounds"] if result["stage"] else 0),
        "total_sounds": sum(sp["sounds"] for sp in result["sprites"]) + (result["stage"]["sounds"] if result["stage"] else 0),
        "categories": dict(all_categories.most_common()),
        "unique_opcodes": len(all_opcodes),
        "variables": all_variables,
        "variable_count": len(all_variables),
        "lists": all_lists,
        "list_count": len(all_lists),
        "broadcasts": result["stage"].get("broadcasts", []) if result["stage"] else [],
        "extensions": extensions,
        "features": features,
    }

    asset_images = [f for f in namelist if f.endswith((".svg", ".png", ".jpg", ".gif"))]
    asset_sounds = [f for f in namelist if f.endswith((".wav", ".mp3"))]
    result["assets"] = {
        "image_files": len(asset_images),
        "sound_files": len(asset_sounds),
    }

    return result
