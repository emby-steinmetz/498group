/* TRANSLATION IS THE ENGLISH WORD, IS THE ANSWER. 
   maybe replace with a more intuitive convention*/

let words = [];
let index = 0;
let mistakes = 0;
let total = 0;

const currWords = Array.from(document.querySelectorAll('.word'));
const currTrans = Array.from(document.querySelectorAll('.translation'));
const counterElement = document.getElementById('counter');
const mistakesElement = document.getElementById('mistakes');
const nextButton = document.getElementById("next");
const resetButton = document.getElementById("reset");

// -----------------------------------------
// Load saved phrases from Chrome storage
// -----------------------------------------

async function loadWords() {
    try {
        const stored = await chrome.storage.local.get(null);

        words = Object.entries(stored)
            .filter(([key, value]) => {
                return (
                    key.startsWith("phrase:") &&
                    (
                        typeof value?.originalText === "string" ||
                        typeof value?.text === "string"
                    )
                );
            })
            .map(([, value]) => {
                return {
                    q: (value.originalText || value.text || "").trim(),
                    a: (value.translatedWord || value.definition || "").trim()
                };
            })
            .filter(card => card.q.trim() && card.a.trim());

        //make sure quiz state is reset
        index = 0;
        mistakes = 0;
        total = words.length;
        nextButton.disabled = false;

        newQuiz();
    } catch (error) {
        console.error("Error loading quizzes:", error);

        currWords.forEach(el => el.textContent = "Error loading words.");
        currTrans.forEach(el => el.textContent = "Error loading translations.");
        counterElement.textContent = "Words Seen: 0 / 0";
        mistakesElement.textContent = "Mistakes: 0";

        //disable stuff?
    }
}

// -----------------------------------------
// select element handling
// -----------------------------------------

function select(event) {
    const element = event.target;
    // Remove selected class from all elements in the same div
    //call match function if both a word and a translation are selected
    if (element.classList.contains('word')) {
        currWords.forEach(el => el.classList.remove('selected')); //siblings
        element.classList.add('selected');

        const transSelected = currTrans.find(el => el.classList.contains('selected'));
        if (transSelected) {
            match(element, transSelected);
        }  
    } else if (element.classList.contains('translation')) {
        currTrans.forEach(el => el.classList.remove('selected'));
        element.classList.add('selected');

        const wordSelected = currWords.find(el => el.classList.contains('selected'));
        if (wordSelected) {
            match(wordSelected, element);
        }
    }
}

// -----------------------------------------
// incorrect answer handling
// -----------------------------------------

function incorrect(wordSelected, transSelected) {
    wordSelected.classList.add('incorrect');
    transSelected.classList.add('incorrect');

    setTimeout(() => {
        wordSelected.classList.remove('incorrect');
        transSelected.classList.remove('incorrect');
    }, 1000);
}

// -----------------------------------------
// correct answer handling
// -----------------------------------------

function correct(wordSelected, transSelected) {
    wordSelected.classList.add('correct');
    transSelected.classList.add('correct');

    setTimeout(() => {
        wordSelected.classList.remove('correct');
        transSelected.classList.remove('correct');
    }, 1000);
}

// -----------------------------------------
// check if the selected word and translation match
// -----------------------------------------

function match(wordSelected, transSelected) {
    const pair = words.find(element => element.q === wordSelected.textContent);
    if (!pair) {
        return;
    }

    if (pair.a === transSelected.textContent) {
        correct(wordSelected, transSelected);
        wordSelected.classList.add('disabled');
        transSelected.classList.add('disabled');
    } else {
        incorrect(wordSelected, transSelected);
        mistakes++;
    }

    //remove selected class from both elements
    wordSelected.classList.remove('selected');
    transSelected.classList.remove('selected');

    mistakesElement.textContent = `Mistakes: ${mistakes}`;
}

// -----------------------------------------
// Next set of words for matching
// -----------------------------------------

function newQuiz() {
    //clear previous selections and states
    currWords.forEach(el => {
        el.classList.remove('selected', 'correct', 'incorrect', 'disabled');
        el.style.pointerEvents = 'auto';
    });

    currTrans.forEach(el => {
        el.classList.remove('selected', 'correct', 'incorrect', 'disabled');
        el.style.pointerEvents = 'auto';
    });

    //stop if there are no more words
    if (index >= total) {
        counterElement.textContent = `Words Seen: ${index} / ${total}`;
        nextButton.disabled = true;
        return;
    }

    const n = Math.min(6, total - index);

    //fill the six slots
    for (let i = 0; i < 6; i++) {
        if (i < n) {
            currWords[i].textContent = words[index + i].q;
            currTrans[i].textContent = words[index + i].a;
            currWords[i].style.display = '';
            currTrans[i].style.display = '';
        } else {
            // Hide unused slots in the final quiz
            currWords[i].style.display = 'none';
            currTrans[i].style.display = 'none';
        }
    }

    index += n;
    if(index === total) {
        nextButton.disabled = true;
    }

    //RANDOMIZE ORDER OF WORDS AND TRANSLATIONS

    counterElement.textContent = `Words Seen: ${index} / ${total}`;
    mistakesElement.textContent = `Mistakes: ${mistakes}`;
}

// -----------------------------------------
// Reset quizzes
// -----------------------------------------

function reset(){
    index = 0;
    mistakes = 0;
    nextButton.disabled = false;
    //shuffle array of words
    //words.sort(() => Math.random() - 0.5);

    newQuiz();
}

// -----------------------------------------
// Listen for changes to saved phrases
// -----------------------------------------

chrome.storage.onChanged.addListener((changes, area) => {
    if (
        area === "local" &&
        Object.keys(changes).some(key => key.startsWith("phrase:"))
    ) {
        void loadWords();
    }
});

// -----------------------------------------
// Event listeners
// -----------------------------------------

document.addEventListener("DOMContentLoaded", () => {
    //document.querySelectorAll(".word").forEach(el => el.addEventListener("click", select));
    //document.querySelectorAll(".translation").forEach(el => el.addEventListener("click", select));

    currWords.forEach(el => el.addEventListener("click", select));
    currTrans.forEach(el => el.addEventListener("click", select));

    resetButton.addEventListener("click", reset);
    nextButton.addEventListener("click", newQuiz);

    void loadWords();
});