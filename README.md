# Podium Lab (working name)

Static motorsport fan site. A scheduled GitHub Action downloads F1DB, builds JSON, and deploys to GitHub Pages.

## Run locally (Python 3.12+)
    pip install -r requirements.txt
    python -m unittest discover -s tests -v
    python pipeline/build_data.py
    python pipeline/predict.py
    python -m http.server -d site 8000      # open http://localhost:8000

## Publish
1. Create a GitHub repository and push this folder to the `main` branch.
   Include the hidden `.github` folder.
2. Settings > Pages > Source: **GitHub Actions**.
3. Actions tab > "Update data and deploy" > Run workflow.

## Output
- `site/data/summary.json`: what the page shows
- `build/model_dataset.csv`: one row per driver per race since 2014, for the podium model

## Notes
- Data: F1DB, CC BY 4.0. Keep the credit in the footer.
- The countdown counts days, because the time zone of F1DB race times has not been confirmed.
- GitHub can disable scheduled workflows in a public repo after 60 days without activity.
- If F1DB has not listed the next season's calendar yet, the page says so.

## Predictions
- Logistic regression. `early` uses form and circuit history; `grid` adds the starting grid.
- To add a grid by hand, edit `pipeline/manual_grid.json`: the race date (`YYYY-MM-DD`, as shown on the site)
  and F1DB driver ids in grid order. The ids are printed in the `predict.py` step of each run. Commit and push.
- `history/predictions.json` is committed by the workflow. Run `git pull` before you push.
- Only predictions made before race day (UTC) are recorded.

## Games
`site/games.html` with scripts in `site/games/`. Plain JavaScript and Canvas, no build step.
Personal bests and ghost laps stay in each visitor's browser (`localStorage`).
The game's wet or dry setting is picked from the next race date; it is not a weather forecast.
