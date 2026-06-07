const express = require("express");
const session = require("express-session");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const sqlite3 = require("sqlite3").verbose();

const app = express();

const db = new sqlite3.Database("./database.db");

db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS players (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            score INTEGER DEFAULT 0
        )
    `);
});

app.use(express.urlencoded({ extended: true }));

app.use(
    session({
        secret: "CHANGE_THIS_SECRET",
        resave: false,
        saveUninitialized: false
    })
);

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

passport.use(
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: "/auth/google/callback"
        },
        (accessToken, refreshToken, profile, done) => {
            return done(null, profile);
        }
    )
);

function requireLogin(req, res, next) {
    if (req.isAuthenticated()) return next();
    res.redirect("/");
}

app.get("/", (req, res) => {
    res.send(`
    <html>
    <body style="font-family:sans-serif;text-align:center;">
        <h1>Explosion Clicker</h1>
        <a href="/auth/google">
            <button style="padding:15px;">Login With Google</button>
        </a>
    </body>
    </html>
    `);
});

app.get(
    "/auth/google",
    passport.authenticate("google", {
        scope: ["profile", "email"]
    })
);

app.get(
    "/auth/google/callback",
    passport.authenticate("google", {
        failureRedirect: "/"
    }),
    (req, res) => {
        db.run(
            `INSERT OR IGNORE INTO players(id,name,score)
             VALUES(?,?,0)`,
            [req.user.id, req.user.displayName]
        );

        res.redirect("/game");
    }
);

app.get("/game", requireLogin, (req, res) => {
    db.get(
        "SELECT score FROM players WHERE id=?",
        [req.user.id],
        (err, player) => {
            db.all(
                `
                SELECT name, score
                FROM players
                ORDER BY score DESC
                LIMIT 10
                `,
                [],
                (err2, leaders) => {
                    let leaderboardHTML = "";

                    leaders.forEach((p, index) => {
                        leaderboardHTML += `
                        <div>
                        [${index + 1}TH]: [${p.name} // ${p.score}]
                        </div>
                        `;
                    });

                    const score = player?.score || 0;
                    const explodeChance = (score * 0.5).toFixed(1);

                    res.send(`
                    <html>
                    <body style="font-family:sans-serif;text-align:center;">
                        <h1>${score}</h1>

                        <p>
                            Explosion Chance:
                            ${explodeChance}%
                        </p>

                        <form method="POST" action="/click">
                            <button
                                style="
                                    background:red;
                                    color:white;
                                    font-size:30px;
                                    padding:30px;
                                    border:none;
                                    cursor:pointer;
                                "
                            >
                                CLICK
                            </button>
                        </form>

                        <h2>Leaderboard</h2>
                        ${leaderboardHTML}
                    </body>
                    </html>
                    `);
                }
            );
        }
    );
});

app.post("/click", requireLogin, (req, res) => {
    db.get(
        "SELECT score FROM players WHERE id=?",
        [req.user.id],
        (err, player) => {
            let score = player.score;

            const explosionChance = score * 0.005;

            if (Math.random() < explosionChance) {
                score = 0;
            } else {
                score++;
            }

            db.run(
                "UPDATE players SET score=? WHERE id=?",
                [score, req.user.id],
                () => {
                    res.redirect("/game");
                }
            );
        }
    );
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log("Running on port " + PORT);
});
