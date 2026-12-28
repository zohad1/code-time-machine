def average(numbers):
    total = 0
    for number in numbers:
        total += number
    return total / len(numbers)


marks = {"Ayesha": [81, 92, 77], "Bilal": [64, 70], "Chris": []}
averages = {}
for name, results in marks.items():
    averages[name] = average(results)
print(averages)
