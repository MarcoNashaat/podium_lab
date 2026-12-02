# Podium Lab (working name)

Static motorsport fan site. A scheduled GitHub Action downloads F1DB, builds JSON, and deploys to GitHub Pages.

## Run locally (Python 3.10+, no packages needed)
    python -m unittest discover -s tests -v
    python pipeline/build_data.py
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
