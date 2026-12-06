"""Decode Garmin FIT exports (*.fit or *.fit.gz, any folder depth) into session summaries.
   python -m venv .venv && .venv/bin/pip install fitdecode
   .venv/bin/python -I scripts/fit-sessions.py <export_dir> <sessions.json>
Output: [{file, device, session}] for scripts/garmin-import-sql.ts. Contains personal
training data: write it outside the repository.
"""
import datetime, glob, gzip, json, os, sys
import fitdecode

KEYS = ("start_time sport sub_sport total_elapsed_time total_timer_time total_distance total_ascent avg_speed "
        "enhanced_avg_speed max_speed enhanced_max_speed avg_heart_rate max_heart_rate avg_power max_power avg_cadence "
        "total_calories pool_length pool_length_unit num_active_lengths").split()

def plain(v):
    return v.isoformat() if isinstance(v, datetime.datetime) else v

out = []
paths = sorted(glob.glob(os.path.join(sys.argv[1], "**", "*.fit*"), recursive=True))
for path in paths:
    opener = gzip.open if path.endswith(".gz") else open
    sessions, device = [], None
    with fitdecode.FitReader(opener(path, "rb"), check_crc=fitdecode.CrcCheck.DISABLED, error_handling=fitdecode.ErrorHandling.WARN) as fr:
        for fm in fr:
            if not isinstance(fm, fitdecode.FitDataMessage):
                continue
            if fm.name == "file_id" and fm.has_field("garmin_product"):
                device = plain(fm.get_value("garmin_product"))
            elif fm.name == "session":
                sessions.append({k: plain(fm.get_value(k)) if fm.has_field(k) else None for k in KEYS})
    for i, s in enumerate(sessions):  # multisport files have one session per sport
        out.append({"file": os.path.basename(path) if i == 0 else f"{os.path.basename(path)}#{i}", "device": device, "session": s})
json.dump(out, open(sys.argv[2], "w"), default=str)
print(f"{len(paths)} files, {len(out)} sessions")
