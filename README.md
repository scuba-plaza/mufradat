# Mufradat

A local web app for building your Modern Standard Arabic Anki deck, one card at a time.
Nothing is generated or paid for unless you press the button for it.

## Words

The project says each thing one way, in the screens, the API, the code, the specs and this file; `src/glossary.test.ts` keeps the sentences to it.

| Say | It is | Never |
|---|---|---|
| word | one headword with its details, tags, hints, forms, example and clips, and its approval | card, note, entry |
| entry | a row of the frequency list or of the Wiktionary data | for a word |
| headword, English meaning, English hint, Arabic hint, example, example translation, target | the parts of a word | lemma, sentence |
| clip | one recording: of the word, of the example or of a form | slot |
| not started, in progress, ready, approved, suspended | where a word stands | draft, todo |
| Anki card, Anki note | a Recognition or Production card of a word in Anki, and what Anki holds for a word | card or note alone |
| the Anki deck “name”, subdeck | the one deck that `deck_name` names, and a deck inside it | the deck, the root, Arabic |
| flag | an Anki flag, by colour, each colour standing for what is wrong with the Anki card | error |
| suspended, leech, marked | what Anki shows of a word; Mufradat can ask for the first two | |
| change | a request from Mufradat to Anki: a flag, a suspension, the leech tag | edit, request |
| waiting for Anki, applied | a change the add-on has not yet done, or has done | pending, acknowledged |
| edited since Anki had it | an export would update the Anki note | changed |
| sync, export | Mufradat reads what Anki has; Mufradat builds a package that Anki imports | |
| backup, workspace | a saved copy of the workspace; the folder of the database, the clips and the backups | snapshot, root |
| in Mufradat | | here |

A change in Mufradat reaches Anki in one of two ways. What Mufradat owns (the text, the hints, the forms, the example, the clips, the details and the tags) goes with the export. What Anki owns (the flags, the suspension, the leech tag and the deck) is read by the sync and changed by asking the add-on.

## Run

    mufradat            # prints http://127.0.0.1:3000; open it yourself
    PORT=3100 mufradat  # another port

From a checkout (Node 24 and the pnpm in `packageManager`): `pnpm install && pnpm build && ./bin/mufradat`.
With Nix: `nix build`; the flake's `overlays.default` adds `mufradat` to nixpkgs.

## The flow

1. Press Continue on the home page to pick up where you left off: the card you edited last that is not approved, or, when none is left, the most frequent word you have not started. You can also pick a word from the list or find it with the search bar. Opening a word creates its bare card from Wiktionary.
2. Edit the card where it is shown. Text saves when you leave it or press Enter. Each side of the card has its own hint in quiet text under it, the Arabic hint under the headword and the English hint under the English meaning; in the deck the Arabic hint is on the front of the recognition card, the English hint on the front of the production card and the back of the recognition card. Regenerating never overwrites what you typed. Tags and the lexical fields (part of speech, gender, root, verb form) are not on the card page: the tag icon right of Reset word opens the Tags and details dialog. A tag has no spaces (typing Lesson 1 stores lesson_1), is saved when you press Enter or leave the field, and does not take an approval back. The forms sit in one compact panel under the headword, whose border shows the state of their audio (dashed when a form has none, amber when one is out of date, red on a failure), and the pencil icon at its right opens the dialog where they are edited; with no forms the panel is dashed, says No forms, and shows a plus icon instead. Reset word, the ↺ button right of the word counter at the top of the card, asks first, and then deletes the card with its example, forms, tags, changes waiting for Anki and audio clip rows, so that the word is back to Not started (an approved card leaves the export, a word you added outside the frequency list leaves the list and is found again by searching for it); the audio files stay in the workspace until Prune audio (step 7) removes them. The Suspended switch, at the top right of the Details in that dialog, sets the word aside at once, keeping its approval: Continue and the arrows skip it and the export leaves it out, while it stays in the list and in every search, marked suspended and last in the default list, and the Suspended tab of the list shows all such words. On the card, a Suspended mark in the top bar says so without opening the dialog (it opens the dialog at the switch), and the bar below offers Next. It suspends the word's Anki cards too (the Recognition card, and the Production card of the thousand commonest words) once the add-on in Anki has applied the change (see The Anki add-on). A word is suspended when all of its Anki cards are, so a word that Anki suspends, a leech for example, is suspended in Mufradat after the next sync, and a word with only some of its Anki cards suspended is not. Mufradat sees only the Anki cards inside the Anki deck that `deck_name` names; for a word whose Anki cards are all outside it, Mufradat keeps what it set, because a sync cannot show what those cards have. Switching it off brings the word back, and Reset word also takes back a suspension that Anki has not taken yet.
3. Optionally generate an example (a Mistral agent), and generate or upload audio per clip (Google TTS, MP3 upload). The word and the example each have a capsule of icon buttons at the right of their field: Play (it shows that the clip is playing and is disabled meanwhile; a clip you generate or upload plays by itself, after the one that is playing, if there is one), Generate (Regenerate once there is audio), Upload and Remove, and on the example also New example, set apart by a divider. The capsule holds icon buttons of 24px (32px from 1024px wide): one row above its field below 640px, and one column at the right of its field from 640px, where the field is kept at least as tall so nothing moves; the text stays centred on the page. Its border shows the state of the audio: dashed when there is none, amber when the Arabic changed since the audio was made, red while a failure is shown. While something is generated, uploaded or imported, a spinner replaces the icon of the play button (or of the Export icon, or the label of the button), so nothing on the page moves. Removing a clip takes the card's approval back and leaves the audio file in place until Prune audio (step 7). A failure is shown under its text and changes nothing else. The bar at the bottom says what the card still needs.
   The app calls the agent set by `mistral_agent_id` and `mistral_agent_version` in the config (the Files section below), so the Mistral API key must belong to the workspace that owns it; the agent holds the instructions, model and sampling settings. The app sends the fields of the card that are not empty as a JSON object (`headword`, `pos`, `english`, `gender`, `root`, `verb_form`, `forms`, `hint`, `hint_ar`, and the `current_example` when the card has one, so that the agent writes another sentence); a card with no English meaning gets no request, only an error. The agent answers with a JSON object of `sentence` and `translation`, which the card keeps. The app saves the answer only if the sentence has 2 to 12 words, is Arabic, has no square brackets and has a vowel mark on every word, and the translation is not Arabic (the rules of the agent's prompt that code can check). The agent does not name the word of the card, so the app marks the headword or a form of it as it does for a typed example (next paragraph); when the word is not in the sentence or stands twice, the sentence is kept unmarked: select the letters you are teaching.
   An example you type is marked the same way when you leave the field, looking for the headword and then the forms (also with a preposition, conjunction or pronoun attached, which are left out of the mark). While you edit, selecting letters marks exactly those letters instead, part of a word included when you leave the field: the letters selected last are marked, so you can adjust the selection for as long as you like, and to take a mark away you delete its brackets in the field (only a sentence you newly type is marked by itself). There is no button and nothing to type; the brackets in the field are the same mark and may be typed.
4. Approve (it opens the next word). Editing an approved card takes the approval back.
5. Export, the download icon right of the Search button on the home page (hover it to read how many cards it exports): it opens a dialog that exports the approved cards of the search last made, as one Anki package, handed to your browser to save where you choose. With nothing searched that is every approved card; with `tag:re:lesson_.*` it is the approved cards of those lessons, all of them and not just the page shown. The icon is disabled when the search finds no approved card, and a search the bar cannot read is named under the bar. Text typed in the bar changes nothing until it is searched. There is one Anki deck, the one `deck_name` in the config names, and the dialog's optional Subdeck (`Lec 3`, or `Lec 3::Verbs` for a deeper level; blank for that deck itself) says where the cards that are new to Anki go inside it. A card the last sync found in Anki is put in that deck itself, where an import leaves it anyway, so that no empty deck appears; the package declares only the decks some card is in, and the dialog says how many cards are new and how many Anki already has, and, before the first sync, that Mufradat has not synced with Anki yet. The last subdeck used is offered next time but never filled in for you. The file name ends with the subdeck. Each card's tags go into the package as Anki tags, after its pos:: and rank:: tags. Nothing is written to the workspace. The same cards always give the same bytes. Anki matches a note by its id and updates one it already has only when the package's note is newer than its own; a change of a card's tags counts as newer, so tags changed in Mufradat reach Anki on the next import, and still do not take an approval back. An update replaces the note's tags with the package's: a tag you added in Anki itself, and the leech and marked tags Anki sets, are removed from every note it updates. Import with Update notes set to Always: Anki's default, only if newer, skips a note that was changed in Anki after your last edit in Mufradat, its tags included.
6. Sync with Anki, in the menu (the ⋯ button at the right of the top bar), when you want to see what Anki shows of your words: it reads the Anki deck that `deck_name` in the config names, and its subdecks, from Anki's collection file (`anki_collection` in the config, the first Anki profile by default). It reads a copy of the file, so Anki may stay open, and it writes nothing to Anki; nothing syncs by itself. The word list then marks a word's flags, leech and marked state beside its English meaning, and the Tags and details dialog of the card (step 2) has an In Anki section with the flag, suspension and deck of each of its Anki cards. The card screen shows the flags of the word's Anki cards beside the tag icon, each flag once, and a pause mark when only some of its Anki cards are suspended; that button opens the dialog at the In Anki section, and hovering it names the cards. A word suspended altogether is shown by the Suspended mark instead. A word edited in Mufradat after Anki last had it is changed in Mufradat: export and import it again. The dialog says how many of your words Anki has and as how many Anki cards (a word has a Recognition card, and the thousand commonest words also a Production card, so Anki has more cards than words), and also counts the suspended words and the words with only some Anki cards suspended, the approved words that are not in Anki, the Anki cards of your words found outside that Anki deck, and the notes in that Anki deck that are not words in Mufradat. A failed sync says why and keeps the sync before it. The In Anki section also changes what Anki should have: a flag of each Anki card (the Recognition card, and the Production card of the thousand commonest words) and the leech tag of the word; the suspension of both Anki cards is changed with the Suspended switch of the details. Such a change is not an edit of the card, so it takes no approval back and changes no edit time. It is shown as waiting for Anki, with Discard, until the add-on in Anki has applied it (see The Anki add-on), and a flag is cleared by hand there, with Clear flag, never by approving.
7. Now and then, Prune audio, in the menu (the ⋯ button at the right of the top bar). Audio files are named by the hash of their bytes and are never deleted when a clip is removed or replaced, a form is removed or a word is reset, so they pile up. It counts the files that no clip refers to, asks, and deletes only those; a clip whose text changed since it was made still refers to its file, so that file is kept.

## The search bar

The bar on the home page searches, filters and sorts the one list. Words you type are looked for in the Arabic and in the English, ignoring vowel marks and the differences between أ إ آ and ا, between ى and ي, and between ة and ه; a word of four letters or more still matches with a typo, and the closest match comes first. When the query has text or a free-text `re:` pattern, the Wiktionary entries that have no card yet are searched with your cards and the frequency words, and show as not started. Terms are separated by spaces and all of them have to hold, at most 12 of them; a comma inside a field means or, at most 12 values. A term the bar cannot read, or a quote that is not closed, is named under the bar and no words are listed.

The fields are `status:` (`todo`, a word with no card; `progress`, the card lacks something; `ready`, nothing lacks and it is not approved; `approved`; `suspended`, all of its Anki cards are suspended, in Anki or by the Suspended switch), `pos:`, `rank:` (a number, a range such as `1-500`, or `none` for a word outside the frequency list: a card you added yourself and, in a text or `re:` search, a Wiktionary entry), `root:` (vowels ignored), `gender:` (`m`, `f`, `m+f`), `verbform:`, `edited:` (a span such as `7d`, `12h` or `2w`, or `none` for never), and `tag:` (the whole name, ignoring case). A minus in front of a field term takes the words out; to find text that starts with a minus, quote it. `sort:` orders by `rank`, `edited`, `arabic` or `english`, a minus is descending and words without a value come last; only one `sort:` is allowed. After a sync, `flag:` finds a flag by its colour (`purple`, `red`, `orange`, `blue`, `green`, `pink`, `turquoise`, or `any` or `none`), `fix:` finds it by the error it stands for (`hint`, `audio`, `arabic`, `english`, `example`, `forms`, or `any`, which leaves the free turquoise flag out), and `anki:` takes `leech`, `marked`, `missing` (the word is nowhere in Anki; add `status:approved` for what still needs exporting), `changed` (the word was edited in Mufradat after Anki last had it, so an export would update the note) and `pending` (a change made in Mufradat has not reached Anki yet). `flag:`, `fix:`, `status:suspended` and `anki:leech` go by what the word's Anki cards will have once the changes made in Mufradat have reached Anki. Each matches when any of the word's Anki cards has it, and none but `pending` match before the first sync; `fix:any anki:changed` is the list of words fixed in Mufradat that Anki does not have yet.

### Anki flags

Six of Anki's seven flags are reserved, one kind of error each, so that a flag set in a review session says what to fix. Name them like this in Anki too (Browse, the sidebar, Flags, right-click a flag, Rename), or the colours will be forgotten; the names are kept per Anki profile, are not synced to other devices and AnkiDroid ignores them. Mufradat never reads them.

| Colour | `fix:` | Name in Anki | Meaning |
|---|---|---|---|
| purple | `hint` | Hint missing | a similar card exists and the hint (disambiguation note) is missing |
| red | `audio` | Audio wrong | the audio is missing or wrong |
| orange | `arabic` | Arabic wrong | the vowel marks or the spelling are wrong |
| blue | `english` | English wrong | the English meaning or the example translation is wrong |
| green | `example` | Example poor | the example sentence is unnatural or does not make the word clear |
| pink | `forms` | Forms/details wrong | a plural, masdar, root, gender, verb form or part of speech is wrong |
| turquoise | none | | free for your own use |

### What Anki does when you import a deck again

Tested against Anki 26.09. Anki matches a note by the id Mufradat writes into it and never by deck or by field text:

- A note Anki already has is not duplicated and its cards stay in the deck they are in, whatever deck the package names. The package's deck decides only where a note that is new to Anki goes. Anki creates a deck for any card of the package that points at it, also when that card's note is elsewhere, which is how an empty deck can appear; so an export names the subdeck only for the cards that are new to Anki as far as the last sync knew, and a sync that is out of date can still leave an empty subdeck behind. An import never moves a card Anki has: to put the cards you already have into subdecks, use Change Deck in Anki (Browse, select the cards, Ctrl+D); the next sync sees them there.
- Its fields are updated when the package's note is newer than Anki's (always, if Update notes is set to Always), and its tags are replaced by the package's. Tags you added in Anki and the leech and marked tags are removed, and a package cannot carry leech or marked.
- The flag, the suspension, the due date, the intervals, the memory state and the review history of a card Anki already has are never touched by an import, so importing again cannot lose what you learned. For the same reason it cannot set or clear a flag or a suspension: that is the add-on's work.

### The Anki add-on

An import cannot change a card Anki already has, so the flags, suspensions and leech tags you set in Mufradat reach Anki through a small add-on, `anki-addon/mufradat`, that runs inside Anki. Mufradat writes the changes still waiting to `anki-changes.json` in the workspace; the add-on applies each one once, when a profile opens, after an import or any edit of a note, and from Tools, Apply Mufradat changes, and lists the ones it has applied in `anki-applied.json`, which Mufradat reads on its next request. Each change is one undo step in Anki. A change for a card Anki does not have yet waits and is applied once an import has brought the card.

It changes a card only with Anki's own operations (set a flag, suspend, unsuspend, add or remove a tag), never in the collection file, so the due date, the intervals, the memory state and the review history of a card stay exactly as they were, also for a card in learning; unsuspending brings a card back to where it was, and a buried card stays buried. Its tests prove that on review and learning cards (`cd anki-addon && python -m unittest discover -s tests`, with Anki's Python library, which ships with Anki or installs with `pip install anki`).

Install it once, with a symlink, and restart Anki; take a backup in Anki first (File, Create Backup):

    ln -s "$PWD/anki-addon/mufradat" ~/.local/share/Anki2/addons21/mufradat

If your workspace is not `~/.local/share/mufradat`, change the two paths in the add-on's config (Tools, Add-ons, Mufradat changes, Config). Anki's own flag, suspension and leech remain yours to set in Anki too; a change made in Mufradat and applied once is never applied again, so what you then set in Anki stays. An import still removes the leech tag of every note it updates, as above; set it again in Mufradat if you want it back. A leech change also moves Anki's time on the note, which a flag or a suspension does not, so an import skips a text edit made in Mufradat before it and not yet exported, unless Update notes is set to Always: export the word before you change its leech tag.

Learning is lost only when a note is deleted in Anki, or after Reset word in Mufradat: a reset card gets a new id, so the next import adds a second note to Anki and leaves the old one, with its history, where it was (the sync counts it among the notes in the Anki deck that are not words in Mufradat).

### Patterns, always written re:

A pattern is written with `re:` in front of the value, in every place a pattern can go: `re:kitab.*` looks in the Arabic and the English of the free text, `tag:re:lesson_[0-9]+` in the tags and `root:re:ك.تب` in the root. It is the only way in: a plain `tag:` or `root:` value is the whole name as typed, and the fields that take fixed values (`status:`, `pos:`, `rank:`, `gender:`, `verbform:`, `edited:`, `sort:`) refuse a pattern. Quotes are always literal, never a pattern. A value that starts with `re:` is one pattern, commas included, so `{1,2}` needs no escape; after a comma, another `re:` starts another pattern. A pattern matches the same folded text as plain search (lowercase, no vowel marks, أ إ آ as ا, ى as ي, ة as ه) and is folded the same way itself, so `re:مدرسة` and `tag:re:Lesson_1` find what you mean; it matches anywhere inside the field, and `^` and `$` hold it to the start and the end.

Inside `re:` a piece of the pattern is: a literal character; `\` before ASCII punctuation to take it literally (`\*`, `\{`); `.` as any one character but a newline; the classes `\d`, `\w`, `\s` and their capitals (any letter or digit counts, Arabic included); `\p{Arabic}`, `\p{L}`, `\P{N}` and the like, the general categories and the scripts by their Unicode names (Unicode 17.0); `[a-d2-6]` and `[^a-z]`, with those classes and escapes allowed inside them; the escapes `\n`, `\t`, `\r`, `\f` and `\v`, `\x41`, `\x{643}` and `\u0643` for one character; `^` and `$` for the start and the end of the field and `\b` and `\B` for a word edge and its opposite; the quantifiers `?`, `*`, `+`, `{2}`, `{2,}` and `{2,5}`, up to 100; and `(abc|123)` for either side. Nothing else: no capture groups, no lookarounds, no backreferences, no lazy or possessive quantifiers and no flags such as `(?i)`, and a pattern always matches in time proportional to the text however it is written. A pattern the bar cannot read is named under it. Because the text is folded to small letters before the search, `\p{Lu}` finds nothing, while `\P{Lu}` finds everything.

A pattern written for an earlier version may read differently now. `\n`, `\t`, `\r`, `\f` and `\v` are control characters and `\b` and `\B` word edges, where they were the plain letters; `\x41` and `\u0041` are one character each; any other letter, digit or non-ASCII character after a backslash, such as `\q`, is an error where it was the plain character; `a{2}` means exactly two `a` where it was the text `a{2}`, and a `{` that starts no quantifier (`a{,3}`, `a{2`, a lone `{`) is an error, to be written `\{`; `[[:alpha:]]` is refused where it was an odd class of characters; and `.` no longer matches a newline.

A pattern term only filters: it never ranks, so a query of patterns alone keeps the order of the frequency list, and the fuzzy words you type still bring the closest match first.

Earlier versions took `*` in a tag as any run of characters (`tag:lesson_*`); write `tag:re:lesson_.*` now. The `missing:`, `has:` and `example:` fields, the `>` `>=` `<` `<=` forms of `rank:`, and the calendar dates of `edited:` are gone; `status:progress` and `status:ready` still tell whether a card lacks something or nothing. The tests in `src/lib/query/` hold the exact behavior of every term: this section only explains it.

The download icon right of Search exports the approved cards of the search last made (step 5 of the flow above).

Without a `sort:` the words come in the order of the frequency list, the ones you added last, and with text the closest match first; only the list with nothing typed puts the cards you are working on at the top. The In progress and Ready tabs add `sort:-edited`.

## Backups

Backups in the menu (the ⋯ button at the right of the top bar) opens the list of backups. A backup is the whole workspace at one moment: the database and every audio clip it needs, so a restore never needs audio generated again.

- Taken automatically, with no setting: once a day, on the first visit of the day that finds cards. Nothing else takes one on its own. Back up now takes one when you want it.
- Kept: the newest 14 daily backups, and at most 1 GiB for all of them together; a clip that several backups share counts once. The newest daily backup is kept even when it alone is over the limit. Backups made with Back up now, and imported ones, are never removed on their own and do not count toward the limit. A Mufradat before this one also took backups just before a reset or a restore; those it left behind are kept and removed the same way.
- Restore brings the workspace back to a backup, and ends on the home page. Nothing is saved of the state it replaces, so make a backup first if you may want the current state back. A backup that is damaged, written by a newer Mufradat, or missing audio is refused and nothing changes. Delete… asks first and cannot be undone.
- The dialog also names any clip whose audio file is missing from the workspace, with a link to its card, and any problem the database reports about itself.
- Download saves a backup as one zip file with the database, a manifest and every clip, so a copy can live somewhere other than this computer. The dialog says when you last downloaded one; a download that is cancelled part way does not count.
- Import backup… takes such a zip, checks it (it must be a whole, consistent backup of this app, from this or an older version) and adds it to the list as an Imported backup; it changes nothing by itself. Restore then brings the workspace to it, which is how a new computer or an empty workspace gets the cards and the audio back. A backup can be hundreds of megabytes; the limit is 3 GiB.
- Prune audio never touches a backup's own copies of the audio.
- These backups are on this computer. Copying the workspace folder copies them too.

## Layout

One centered column, 44rem wide on small screens and 58rem from 1024px up, where text, controls and spacing are about 1.2 times as large, the size that 120% zoom gives on a 1920×1200 screen at 100% zoom. The sizes are CSS variables in `src/app/globals.css`, set once and overridden once for the larger screens; browser zoom and the system text size still apply.

## Keyboard

On a word, while no field has focus and no dialog is open: Ctrl+← and Ctrl+→ open the previous and the next word of the list the card was opened from, leaving the current one as it is (a card opened from Continue or from the list with nothing typed walks the frequency list by rank, and a card made outside it has no arrows then). A card that has just left the list it was opened from, such as a word you started in the words not started, goes to where it stands in that list, Ctrl+↑ plays the word and Ctrl+↓ plays the example (nothing happens while that clip is already playing). The list is read again on every press, so in a list sorted by last edit the order changes as you edit. The keys are matched by their position, so they work in any keyboard layout. Keyboard shortcuts in the menu (the ⋯ button at the right of the top bar) lists them.

## Pages

- `/` every word, 30 a page, found with the search bar. With nothing typed: the cards you are working on first (latest edit on top, "in progress" or "ready"), then the words you have not started by frequency, then the approved ones. The tabs above the list show how many words are in each state and filter by it. A card made outside the frequency list shows a dash for its rank. `/?q=…&page=N` is a query and a page
- `/next` goes to the card Continue opens, creating it the first time
- `/cards/<id>` one card
- `/open?rank=N` and `/open?lemma=…&pos=…` go to a word's card, creating it the first time

## Files

- Workspace (`~/.local/share/mufradat`, or `MUFRADAT_WORKSPACE`): `vocabulary.db`, `audio/` (named by the hash of the audio), `snapshots/` (the backups, with their own copy of the audio).
- Icons and share image: `src/app/icon.svg`, `favicon.ico`, `apple-icon.png`, `opengraph-image.png` (Next uses it for Twitter cards too): a stack of flashcards, the letter م in Scheherazade New Bold on a highlighter stripe, on a dark tile. They are static files; Next adds their tags to every page.
- Config `~/.config/mufradat/config.toml`, readable only by you (`chmod 600`); the app refuses to read it otherwise:

      mistral_api_key = "..."
      mistral_agent_id = "ag_..."  # the Mistral agent that writes the examples
      mistral_agent_version = 1  # its version; there is no default for either, a card shows the error until both are set
      google_credentials_file = "~/.config/mufradat/google-credentials.json"  # service account or application default credentials
      audio_rate = 0.9
      # tts_voice = "ar-XA-Chirp3-HD-Achernar"
      # deck_name = "Arabic MSA Core"  # the one Anki deck: export puts cards in it or in a subdeck of it, and Sync with Anki reads it and its subdecks
      # deck_description = "The most common Modern Standard Arabic words in frequency order, with fully vowelled examples."  # what Anki shows for that deck
      # anki_collection = "~/.local/share/Anki2/User 1/collection.anki2"  # read by Sync with Anki, never written
      # model_id = 1700000000002

  `MISTRAL_API_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, `MUFRADAT_ANKI_COLLECTION` and `MUFRADAT_WORKSPACE` override the file.
  Settings, in the menu, shows every one of these keys and changes the file: it keeps the comments and the keys it does not know, keeps the file readable only by you, takes a key out when its field is emptied so that its default applies, never shows the Mistral API key again once it is set, and shows a value that an environment variable decides without letting you change it. A change is in use from the next request, also a change of the workspace folder, which opens the folder named, with the cards that are in it, or none. The deck description is written into the package of an export, and importing the package sets it on the deck in Anki, replacing the one there.
  To update notes already in Anki that were exported under another note type id, set `model_id` to the value they were first exported with.

## Development

    pnpm test        # vitest: card store, approval rules, paging, Anki export, embedded data
    pnpm typecheck   # tsc --noEmit, for the app and for the Cypress specs
    pnpm e2e         # Cypress against a production build; never part of pnpm test
    pnpm e2e:open    # the same, in the interactive runner
    cd anki-addon && python -m unittest discover -s tests   # the add-on, on throwaway collections; needs `pip install anki`

`pnpm e2e` builds the app, starts it on port 3100 (`E2E_PORT`) with an empty temporary workspace and no API keys, so it cannot touch your cards or spend credits, and removes everything afterwards. `E2E_SKIP_BUILD=1` reuses the last build, and Cypress options pass through: `pnpm e2e --spec cypress/e2e/list.cy.ts`.
The specs run in one browser everywhere, locally and in CI: the Chrome for Testing version pinned in `cypress/browser.json`, which `pnpm e2e` downloads once into `~/.cache/mufradat/browsers`. To move to a newer Chrome, change that version; both places follow.
CI runs the type check and the unit tests beside the add-on's tests and `pnpm e2e`, and builds the Nix package when the lockfile or the Nix files change: after a change to `pnpm-lock.yaml`, update the `hash` in `nix/default.nix` to the one the failed build reports.
Cypress downloads its own binary on `pnpm install`; on NixOS that and the downloaded Chrome need `nix-ld`. Set `CYPRESS_INSTALL_BINARY=0` to skip the download when only the unit tests are needed.

The design follows the Notion design system: warm neutrals, soft surfaces, small corners and the system UI font. The colours are CSS variables in `src/app/globals.css` (light, and dark under `prefers-color-scheme`) and the Tailwind names in `tailwind.config.js` point at them, so no component names a colour of its own. Every text, border, focus and fill pair meets WCAG 2.2 AA in both schemes. Controls are 36px high, and 44px from 1024px up and on touch screens. Arabic uses Scheherazade New (in `public/`, the Anki card uses it too).

The card templates and CSS in `data/template/` are the note type "Arabic MSA Word"; the export test pins them.
