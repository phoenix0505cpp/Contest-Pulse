/**
 * Run this once at https://script.google.com (New Project -> Paste -> Run createContestPulseFeedbackForm)
 * to automatically create your Google Form for Contest Pulse suggestions, improvements, bugs, and ratings.
 * Check Execution Log for the generated Form URL, then paste it into Contest Pulse -> CF Tools -> Google Form URL.
 */
function createContestPulseFeedbackForm() {
  var form = FormApp.create("Contest Pulse — Feedback, Suggestions & Rating");
  form.setDescription(
    "Share your rating, new feature ideas, improvements, theme/logo requests, or bug reports for Contest Pulse."
  );

  form.addScaleItem()
    .setTitle("Overall Rating")
    .setHelpText("1 = Needs work, 5 = Love it")
    .setBounds(1, 5)
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("Feedback Category")
    .setChoiceValues([
      "New Feature Request",
      "Improvement Idea",
      "General Suggestion",
      "Bug Report",
      "Theme / Logo Request"
    ])
    .setRequired(true);

  form.addParagraphTextItem()
    .setTitle("Details / Suggestion")
    .setHelpText("Describe the feature, improvement, or bug you noticed.")
    .setRequired(true);

  form.addTextItem()
    .setTitle("Codeforces Handle (Optional)")
    .setRequired(false);

  Logger.log("Live Google Form URL: " + form.getPublishedUrl());
  Logger.log("Edit Google Form URL: " + form.getEditUrl());
}
