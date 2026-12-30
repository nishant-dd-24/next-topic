Files: .github/workflows/android-test.yml, android/app/src/androidTest/java/app/nexttopic/personal/StartTest.java, checks/protected.sha256

The start test on made-up phones asked too early
On a phone whose web view is too old, the test looked for the mark `data-app` and then at once for the words on the page. The words come a moment after the mark, and the page behind them may write over the mark. So the same test could be right on one made-up phone and wrong on the next. Now it waits for the words, and for everything else that isn't there at once. The workflow names the test that failed, and keeps its report.
