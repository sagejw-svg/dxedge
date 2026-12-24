#!/usr/bin/env python3
"""Builds frontend/public/tenth-orbit/audio/ from CC0 packs, plus one commissioned track.

  build_tenth_orbit_audio.py KENNEY_DIR MUSIC_DIR

KENNEY_DIR  clones of github.com/Boyquotes/kenney-{sci-fi-sounds,digital-audio,rpg-audio,
            impact-sounds}-for-godot, copies of Kenney's packs with his CC0 licence
MUSIC_DIR   the files named in MUSIC, from github.com/zuujis-cc0/opengameart-music-N,
            a copy of the OpenGameArt entries whose licence is CC0, and
            tenth_orbit_2075.mp3, the station track, which was generated for this game
            with ElevenLabs Music and is not CC0 (see NOTICE.txt)

Everything becomes mp3, which every phone plays. Effects are mono and trimmed. Each
track has its end faded into its own beginning, so it loops without a seam.
"""
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'frontend/public/tenth-orbit/audio'

# game sound: (seconds kept, loudness, source files). Several files means the game picks one.
SFX = {
    'shot': (.6, -20, ['laser_small_000', 'laser_small_002', 'laser_small_004']),
    'hit': (.4, -20, ['impact_punch_medium_000', 'impact_punch_medium_002', 'impact_punch_medium_004']),
    'ouch': (.5, -17, ['impact_punch_heavy_000', 'impact_punch_heavy_002', 'impact_punch_heavy_004']),
    'die': (.8, -20, ['slime_000', 'impact_soft_heavy_001']),
    'boom': (1.6, -14, ['explosion_crunch_000', 'explosion_crunch_003']),
    'blaze': (1.8, -14, ['low_frequency_explosion_000']),
    'pick': (.5, -23, ['handle_small_leather', 'metal_click']),
    'beep': (.9, -24, ['computer_noise_000', 'computer_noise_002']),
    'alert': (.6, -24, ['two_tone_1']),
    'blink': (.8, -21, ['phase_jump_1']),
    'level': (1.2, -20, ['door_open_000']),
    'level-up': (1.2, -20, ['power_up_2']),
    'rewind': (1.6, -18, ['phaser_down_3']),
    'flash': (1.6, -19, ['force_field_000']),
    'throw': (.5, -22, ['cloth_2']),
}
MUSIC = {  # track: (source file, where the loop starts, how long it runs), in seconds. No length means to the end.
           # A fourth number is that track's own loudness: the quiet one stays quiet.
    'station': ('tenth_orbit_2075.mp3', 0, None), 'dock': ('metal_boss_song_0.mp3', 22.98, 122.73),
    'kestrel': ('new_factory_129bpm_0.ogg', 0, 110.7), 'ochre': ('Currents.ogg', 47.36, 123.24),
    'pale': ('EasternArcticDubstep.MP3', 61.1, 115.64), 'tomb': ('Caves.ogg', 63.91, 123),
    'verdant': ('forest_2_0.ogg', 0, None, -25), 'cinder': ('untitled_metal_track.mp3', 6.29, 134.4),
}
CROSS = 3   # seconds of the end laid over the beginning
LOUD = -21  # LUFS, under the effects


def run(*args):
    return subprocess.run(['ffmpeg', '-hide_banner', '-y', *map(str, args)], capture_output=True, text=True, check=True).stderr


def one(root, name):
    found = sorted(p for p in Path(root).rglob('*') if (p.name.endswith('__' + name) or p.name == name) and p.is_file())
    if not found:
        sys.exit(f'missing source: {name}')
    return found[0]


def level(src, graph=''):
    """Integrated loudness, padded so that even a short click can be measured."""
    out = run('-i', src, '-af', f'{graph}apad=pad_dur=1,ebur128', '-f', 'null', '-')
    return float([line for line in out.splitlines() if line.strip().startswith('I:')][-1].split()[1])


def main(kenney, music):
    OUT.mkdir(exist_ok=True)
    for name, (keep, loud, files) in SFX.items():
        for i, f in enumerate(files):
            src = one(kenney, f + '.ogg')
            cut = f'silenceremove=start_periods=1:start_threshold=-50dB,atrim=0:{keep},afade=t=out:st={keep * .7}:d={keep * .3},'
            run('-i', src, '-map_metadata', '-1', '-af', f'{cut}volume={loud - level(src, cut)}dB,alimiter=limit=.9', '-ac', 1, '-ar', 44100, '-b:a', '64k', OUT / f'{name}{i or ""}.mp3')
    for name, (f, start, keep, *own) in MUSIC.items():
        src = one(music, f)
        whole = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(src)], capture_output=True, text=True, check=True).stdout)
        length = min(keep or whole, whole - start)
        part = f'atrim={start}:{start + length},asetpts=PTS-STARTPTS,'
        gain = (own[0] if own else LOUD) - level(src, part)
        end = length - CROSS
        ready = f'{part}volume={gain}dB,aformat=channel_layouts=stereo,aresample=44100'
        graph = (f'[0:a]{ready},atrim={end},asetpts=PTS-STARTPTS[tail];[1:a]{ready},atrim=0:{end}[head];'
                 f'[tail][head]acrossfade=d={CROSS - .05}:c1=qsin:c2=qsin,alimiter=limit=.9[o]')
        run('-i', src, '-i', src, '-filter_complex', graph, '-map', '[o]', '-map_metadata', '-1', '-b:a', '96k', OUT / f'music-{name}.mp3')
    print(sum(p.stat().st_size for p in OUT.glob('*.mp3')), 'bytes in', len(list(OUT.glob('*.mp3'))), 'files')


if __name__ == '__main__':
    main(*sys.argv[1:])
