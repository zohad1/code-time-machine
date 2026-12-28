# Design notes

## The idea

In 1970 Rainer Wehinger drew a [listening score](https://en.wikipedia.org/wiki/Artikulation_(Ligeti)) for György Ligeti's electronic piece *Artikulation*. Nobody could play from it. It was made so that people could follow the music with their eyes: coloured shapes on white paper, one kind for each kind of sound.

A program has the same problem. It happens too fast to see, and text alone does not show its shape. So a run is drawn as a score.

| On the page | Meaning |
| --- | --- |
| Horizontal position | The step |
| Vertical position | The line of code |
| Thick mark, thin mark | Changed something, only checked something |
| Sand shape | One call of a function |
| Colour | How many calls deep |
| Ring | Printed output |
| Red shape | An error |

## Choices

- **One large sentence before any variables.** It answers "what just happened?" first.
- **No arrows between objects.** Diagrams full of arrows are hard for beginners to read. Values appear where they are used, and a letter marks objects that appear twice.
- **Colour belongs to time.** The code itself uses bold type and two quiet colours, so that the current line stands out.
- **Nothing hides behind a start screen.** The page opens in the middle of a real run.

## References

- *Artikulation*, listening score by Rainer Wehinger, Schott
- [Python Tutor](https://pythontutor.com) by Philip Guo, which taught millions with the same basic idea
- Sites of the year on [Awwwards](https://www.awwwards.com), for large type and visible structure

Typefaces: Schibsted Grotesk and Commit Mono.
