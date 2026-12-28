def quicksort(numbers, low, high):
    if low >= high:
        return
    pivot = numbers[high]
    wall = low
    for i in range(low, high):
        if numbers[i] < pivot:
            numbers[i], numbers[wall] = numbers[wall], numbers[i]
            wall += 1
    numbers[wall], numbers[high] = numbers[high], numbers[wall]
    quicksort(numbers, low, wall - 1)
    quicksort(numbers, wall + 1, high)


scores = [7, 2, 9, 4, 11, 1, 8, 5, 3, 6]
quicksort(scores, 0, len(scores) - 1)
print(scores)
