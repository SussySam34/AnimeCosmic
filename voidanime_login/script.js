const malLoginButton = document.querySelector("#mal-oauth-login");
const malLoginStatus = document.querySelector("#mal-login-status");
const malTerms = document.querySelector("#malTerms");

async function prepareMalSignIn() {
    if (!window.AnimeCosmicMal || !malLoginButton) return;
    const callback = document.querySelector("#mal-login-callback");
    if (callback) callback.textContent = window.AnimeCosmicMal.callbackUrl();
    try {
        const config = await window.AnimeCosmicMal.getConfig();
        malLoginButton.disabled = !config.configured;
        if (malLoginStatus) {
            malLoginStatus.textContent = config.configured
                ? "MAL sign-in is ready. You will authorize AnimeCosmic on MyAnimeList."
                : "MAL API setup is pending. Create a MAL API app, then add its Client ID to the site configuration.";
        }
    } catch (error) {
        malLoginButton.disabled = true;
        if (malLoginStatus) malLoginStatus.textContent = error.message || "MAL setup could not be checked.";
    }
}
prepareMalSignIn();

malLoginButton?.addEventListener("click", async () => {
    if (!malTerms?.checked) {
        malTerms?.reportValidity();
        return;
    }
    malLoginButton.disabled = true;
    if (malLoginStatus) malLoginStatus.textContent = "Opening MyAnimeList authorization…";
    try {
        await window.AnimeCosmicMal.startOAuth("/voidanime_profile/index.html");
    } catch (error) {
        if (malLoginStatus) malLoginStatus.textContent = error.message || "MAL sign-in could not start.";
        await prepareMalSignIn();
    }
});
