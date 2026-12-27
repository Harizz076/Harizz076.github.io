# Harizz076.github.io

My personal website. Plain HTML, CSS and JavaScript, with no build step.

| File | What it does |
| --- | --- |
| `index.html` | All the text and links |
| `style.css` | All the styling |
| `main.js` | Section switching, dark mode, listening bar, album covers, pull requests, guestbook |
| `config.js` | ListenBrainz username, Supabase URL and public key |
| `supabase.sql` | Guestbook table and its security rules |
| `logos/` | Logos, which belong to the organisations they show. The `-dark` ones are recoloured for dark mode |
| `portrait.webp` | The photo behind the dotted portrait. Square, background cut out |
| `licenses/` | Licence for the portrait code, adapted from [cali.so](https://github.com/CaliCastle/cali.so). Also for the envelope icon, from [Bootstrap Icons](https://icons.getbootstrap.com) |
| `favicon.png`, `apple-touch-icon.png` | The browser tab and phone home screen icon: a [record](https://commons.wikimedia.org/wiki/File:Vinyl_record.svg) (public domain). `main.js` spins it |
| `fonts/` | Chakra Petch and Newsreader, with their licences (SIL OFL) |

## Run it locally

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Listening bar

It reads the public ListenBrainz API, so it needs no token. Never add one here.

While a track is playing, ListenBrainz often doesn't know its MusicBrainz IDs
yet. The bar then shows a grey square instead of a cover, and the play icon
links to the profile.

## Logo credits

The [Felicity logo](https://commons.wikimedia.org/wiki/File:Felicity_Logo.png) is
by the Felicity Design Team, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/),
cropped and resized.

## Pull requests

The open source page lists my merged and open pull requests to ListenBrainz and
Jaeger. It asks GitHub's public API for the current list each time the section
is first opened. `index.html` also holds a copy, which is shown when JavaScript
is off or GitHub can't be reached. Pull requests that were closed without being
merged are left out.

## Guestbook

### Set it up

1. In the [Supabase dashboard](https://supabase.com/dashboard), create a
   project on the free plan.
2. Open **SQL Editor**, paste in all of `supabase.sql` and press **Run**.
3. Press **Connect** at the top of the project to find the project URL
   (`https://<project>.supabase.co`) and the publishable key
   (`sb_publishable_...`). Keys are also under **Settings > API Keys**.
4. Put both in `config.js`.

The publishable key is meant to be public. The secret key (`sb_secret_...`) and
the old `service_role` key skip every security rule, so never put them in this
repo.

### Approve a message

1. Open **Table Editor > guestbook**.
2. Find the row where `approved` is `false`.
3. Set `approved` to `true` and save. It appears the next time the page loads.

To hide it again, set `approved` back to `false`.

### Read someone's email address

It's in the `email` column of the same table. Only you can see it, in the
dashboard. The database refuses to give it to visitors, even for approved
messages.

### Delete a message

In **Table Editor > guestbook**, tick the box beside the row, choose
**Delete**, and confirm. This can't be undone.

### Good to know

- Supabase doesn't notify you about new messages, so check the table now and
  then.
- At most 5 messages a minute are accepted, across all visitors. The number is
  in `supabase.sql`.
- Supabase pauses free projects after about 7 days of low activity, and emails
  you first. Press **Resume project** in the dashboard to bring it back. The
  rest of the site keeps working meanwhile.
