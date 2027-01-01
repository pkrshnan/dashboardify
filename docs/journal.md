# Journal plan

A daily journal on the phone and the web: type or talk, whenever something comes to mind. The
text lives in the daily note; recordings stay on the server. Status: planned.

## Goals

- Write or record an entry in one tap from the Journal page.
- Speak freely and get readable text, without audio or text leaving the server.
- Do it daily: the morning check-in, a habit that ticks itself and an evening reminder.
- Read and edit entries in the app or in Obsidian.

Not goals: prompts, search, summaries, "on this day", offline use, tidying typed text or Siri.

## Decisions

| Area | Decision |
| --- | --- |
| Storage | `- HH:MM text` under `## Journal` in the daily note, several a day. After midnight is the new day. |
| Check-in | Feel, effort and tags, before 12:00, on the first visit of a day without one. Skipping hides it for the day on that device. Later visits never ask, so `feel` stays a morning rating. |
| Typed entries | Saved as written, editable |
| Voice | Recorded in the app, transcribed by whisper.cpp (`large-v3-turbo`) on the server. The raw transcript goes into the note first. |
| Tidying | `gemma4:12b` through Ollama fixes punctuation, paragraphs, fillers, false starts and clear mishearings. It never rephrases, summarises or drops a thought. |
| Tidy safety | The raw text stays if the model fails, drops 8 or more words in a row, or returns under 60% or over 120% of the words. A line edited or deleted meanwhile is left alone. |
| Recordings | Audio and raw transcript in `DATA_PATH/journal/`, so the nightly backup has them. The app plays the audio and shows the original. |
| Deleting | In the app, after a confirmation: the line, audio and transcript go at once. A line deleted in Obsidian: the audio and transcript go 7 days later, if the id is in no daily note. A missing note deletes nothing. |
| Offline | None. A failed upload keeps the text or recording on the phone, with Retry. |
| Screen | The app stays open while recording, with a screen wake lock. |
| Interruptions | On a muted mic, a hidden app or 4 s without audio, the clip ends and uploads. Back in the app, a new clip starts by itself, with a Continue button if it can't. The clips make one entry. |
| Habit | A habit with `auto: journal` already ticks from any entry ([habits.md](habits.md)) |
| Reminder | One push at 21:00 if the day has no entry. The time can be changed or turned off. Tap opens `#/journal`. |

Backups keep deleted entries until they age out, which is up to 12 months.

## Data

```markdown
## Journal
- 07:55 Gym felt heavy. <!-- id:k7f3a2 -->
  
  Second paragraph of the same entry.
```

- The id is on the first line. Entries made by the app or API get one; others gain one when
  edited in the app. Until then they are named by time and order, as now.
- A blank line followed by an indented line belongs to the entry, even if an editor stripped
  its two spaces.
- The server now rewrites or removes the lines of the one entry it is asked to.

```
data/journal/2026-11-04/k7f3a2/1.m4a             clips as the phone recorded them
data/journal/2026-11-04/k7f3a2/2.m4a
data/journal/2026-11-04/k7f3a2/recording.json    state, start time, raw transcript
```

These can't be rebuilt. Unfinished recordings are picked up again after a restart.

## API

`JournalService` changes entries; `RecordingService` (`recording.proto`) holds the audio.

| Method | Path | Does |
| --- | --- | --- |
| PATCH | `/v1/days/{day}/journalEntries/{entry}` | Change the text; a stale etag is `409` |
| DELETE | `/v1/days/{day}/journalEntries/{entry}` | Remove the line and its recording |
| POST | `/v1/days/{day}/recordings/{id}/clips` | Upload clip `n`; the first makes the recording. Sending one again is safe. Answers once it is on disk |
| POST | `/v1/days/{day}/recordings/{id}:finish` | No more clips: transcribe. Also happens after 10 minutes with none |
| GET | `/v1/days/{day}/recordings` | Each one's state: transcribing, tidying, done or failed |
| GET | `/v1/days/{day}/recordings/{id}` | The raw transcript |
| GET | `/v1/days/{day}/recordings/{id}:readClip` | One clip's audio |
| POST | `/v1/days/{day}/recordings/{id}:retry` | Run a failed one again |
| DELETE | `/v1/days/{day}/recordings/{id}` | Discard it, with its entry if there is one |

A recording and its entry share an id, and the entry's time is when recording started. Silence
or an empty transcript is a failed recording with no line in the note. Uploads fit under the
64 MB request limit.

## Services

Two containers in `pkrshnan/homeserver`, on the Docker network only, reached by `WHISPER_URL`
and `OLLAMA_URL`. Without `WHISPER_URL` nothing is transcribed and the record button is hidden; without `OLLAMA_URL`
transcripts stay raw. One recording is processed at a time. An unreachable server is tried again every 15 s; one
that answers with an error fails the recording. Tests and the demo use fakes.

The GPU is also the desktop's, so a busy one makes transcription wait or fail. Failed
recordings keep their audio and can be retried.

## Web

A `journal` module at `#/journal/:date?`, as in [navigation.md](navigation.md#places).

- A day stepper, that day's entries, a text box and a large record button.
- The check-in above them when it is due.
- Each entry: edit, delete, and for voice, play and "show original".
- Recording is saved to the phone in chunks as you talk, and removed once the server has it.
  A clip that arrives after the server finished its recording becomes an entry of its own.

Artboards approved 31 Dec.

## Trials

31 Dec, on the server (Radeon RX 7900 XT, 20 GB) and an iPhone home screen app.

**Recording**

- The wake lock held: 89 s untouched with Auto-Lock at 30 s.
- Audio is AAC in `.m4a`, about 1.4 MB a minute.
- Once iOS mutes the mic, `MediaRecorder` captures nothing more, though it still says
  `recording`. Two runs silently kept 6 of 48 s and 17 of 54 s.
- Ending the clip on mute and starting a new one on return worked through two app exits,
  with no tap. Words spoken while leaving are lost.

**Models**, in the official `whisper.cpp:main-vulkan` and `ollama:rocm` containers

- Whisper: 10 minutes of audio in 8 s. `whisper-server --convert` reads the phone's `.m4a`.
- `gemma4:12b`: about 3 s for 250 words once loaded. With Whisper and the desktop it used
  15 GB of the card.
- `gpt-oss:20b`: just as faithful, but slower, and it used 19 of the 20 GB.
- The prompt matters. Without "keep every sentence that says something, including asides;
  keep swearing; when unsure, leave it in", `gemma4` cut three opening sentences and
  `gpt-oss` replaced a swear word. Only two transcripts were tried.

## Build plan

| # | PR | Scope | Tests |
| --- | --- | --- | --- |
| J1 | Plan | This doc, CLAUDE.md, roadmap | |
| J2 | Entries | Ids, paragraphs, update and delete; api.md, vault-format.md | Other lines untouched; stripped blank lines; entries without ids; stale etag |
| J3 | Recordings | `src/journal/` store, upload, read, discard, delete with the entry | A clip sent twice; finish after silence; delete removes files; bad ids |
| J4 | Transcription | Whisper client and queue, raw text into the note; the homeserver compose PR | Restart resumes; silence; failure and retry; deleted while running |
| J5 | Tidying | Ollama client and the checks on its output | A long cut, too short or too long keeps raw; edit wins; model down |
| J6 | Cleanup | The 7-day removal of recordings whose line is gone | Moved to another day; missing note; before 7 days |
| J7 | Journal page | Check-in, typed entries, stepper, edit, delete | Check-in only before 12:00; failed save keeps the text |
| J8 | Voice on the page | Recorder, wake lock, retry, play, original | Mute, hide and stall start a new clip; audio survives a reload; upload failure |
| J9 | Reminder | The 21:00 push and its setting | Skipped after an entry; off; once a day |

## Open questions

- [ ] Journal is under More on the phone. Should it get a tab, or a button on Today?
